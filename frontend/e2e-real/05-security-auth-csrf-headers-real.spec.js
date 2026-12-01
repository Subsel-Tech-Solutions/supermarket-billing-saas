const { test, expect, request: playwrightRequest } = require("@playwright/test");
const { realSignIn, fetchCsrfToken, apiLogin, createSignedInApi, queryMasterDb, queryTenantDb } = require("./helpers/realHelpers");

const BASE_API = "http://127.0.0.1:5000";

test.describe("05. Security: Auth, Cookies, CSRF, Session Revocation & Headers (Real Backend)", () => {
  test("security headers, HTTP-only cookie flags, no JWT leakage, and 401 unauthenticated enforcement", async ({
    page,
    context,
  }) => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE_API });
    try {
      const health = await anon.get("/api/health");
      expect(health.status()).toBe(200);
      const h = health.headers();
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["x-frame-options"]).toBe("SAMEORIGIN");
      expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(h["x-dns-prefetch-control"]).toBe("off");
      expect(h["cross-origin-opener-policy"]).toBe("same-origin");
      expect(h["permissions-policy"]).toContain("camera=(self)");
      expect(h["cache-control"]).toBe("no-store");
      expect(h["x-powered-by"]).toBeUndefined();

      for (const path of ["/api/auth/me", "/api/products", "/api/staff", "/api/reports/dashboard", "/api/admin/stats"]) {
        const res = await anon.get(path);
        expect(res.status(), `unauth GET ${path}`).toBe(401);
      }

      const loginRes = await apiLogin(anon, "owner@freshmart.com", "admin123");
      expect(loginRes.status()).toBe(200);
      const loginJson = await loginRes.json();
      expect(loginJson.data.token).toBeUndefined();
      expect(loginJson.data.accessToken).toBeUndefined();
      expect(loginJson.data.refreshToken).toBeUndefined();
      expect(loginJson.data.user.password).toBeUndefined();

      const setCookies = loginRes
        .headersArray()
        .filter((item) => item.name.toLowerCase() === "set-cookie")
        .map((item) => item.value);
      const accessCookie = setCookies.find((c) => c.startsWith("accessToken="));
      const refreshCookie = setCookies.find((c) => c.startsWith("refreshToken="));
      const xsrfCookie = setCookies.find((c) => c.startsWith("XSRF-TOKEN="));

      expect(accessCookie).toContain("HttpOnly");
      expect(accessCookie).toContain("SameSite=Lax");
      expect(accessCookie).toContain("Path=/");
      expect(refreshCookie).toContain("HttpOnly");
      expect(refreshCookie).toContain("SameSite=Lax");
      expect(refreshCookie).toContain("Path=/api/auth");
      expect(xsrfCookie).toBeTruthy();
      expect(xsrfCookie).not.toContain("HttpOnly");
    } finally {
      await anon.dispose();
    }

    // Browser sign-in must not store JWTs in localStorage or sessionStorage
    await realSignIn(page, "owner@freshmart.com", "admin123");
    const storageDump = await page.evaluate(() => ({
      lsKeys: Object.keys(localStorage),
      lsValues: Object.values(localStorage).join(" "),
      ssValues: Object.values(sessionStorage).join(" "),
    }));
    expect(storageDump.lsKeys).not.toContain("token");
    expect(storageDump.lsKeys).not.toContain("accessToken");
    expect(storageDump.lsKeys).not.toContain("refreshToken");
    expect(storageDump.lsValues).not.toMatch(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./);
    expect(storageDump.ssValues).not.toMatch(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./);
    const browserCookies = await context.cookies();
    expect(browserCookies.find((c) => c.name === "accessToken")?.httpOnly).toBe(true);
  });

  test("CSRF double-submit, disallowed Origin, and impersonation return-to-admin CSRF enforcement", async () => {
    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    const admin = await createSignedInApi(playwrightRequest, "admin@supermarket.com", "admin123", BASE_API);

    try {
      const noCsrf = await owner.api.post("/api/customers", {
        data: { name: "NoCsrf", phone: "9811112233" },
      });
      expect(noCsrf.status()).toBe(403);
      expect((await noCsrf.json()).code).toBe("CSRF_MISSING");

      const badCsrf = await owner.api.post("/api/customers", {
        headers: { "X-CSRF-Token": "0".repeat(64) },
        data: { name: "BadCsrf", phone: "9811112233" },
      });
      expect(badCsrf.status()).toBe(403);
      expect((await badCsrf.json()).code).toBe("CSRF_INVALID");

      const badOrigin = await owner.api.post("/api/customers", {
        headers: owner.headers({ Origin: "https://evil.attacker.test" }),
        data: { name: "BadOrigin", phone: "9811112233" },
      });
      expect(badOrigin.status()).toBe(403);
      expect((await badOrigin.json()).code).toBe("CSRF_ORIGIN");

      // SuperAdmin impersonates Shop 1; return-to-admin must enforce CSRF and restore admin session
      const impRes = await admin.api.post("/api/admin/shops/1/login-as", {
        headers: admin.headers(),
      });
      expect(impRes.status()).toBe(200);

      const retMissing = await admin.api.post("/api/admin/return-to-admin");
      expect(retMissing.status()).toBe(403);
      expect((await retMissing.json()).code).toBe("CSRF_MISSING");

      const impCsrf = await fetchCsrfToken(admin.api);
      const retOk = await admin.api.post("/api/admin/return-to-admin", {
        headers: { "X-CSRF-Token": impCsrf },
      });
      expect(retOk.status()).toBe(200);
      expect((await retOk.json()).data.user.isSuperAdmin).toBe(true);
    } finally {
      await queryTenantDb("DELETE FROM customers WHERE phone = ?", ["9811112233"]).catch(() => {});
      await owner.api.dispose();
      await admin.api.dispose();
    }
  });

  test("logout invalidates accessToken immediately, password change revokes sessions, and refresh reuse revokes family", async () => {
    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    const replay = await playwrightRequest.newContext({ baseURL: BASE_API });
    let tempStaffId = null;

    try {
      // 1. Create dedicated test staff so primary manager/owner sessions & passwords remain pristine
      const email = `sec-session-${Date.now()}@freshmart.com`;
      const createRes = await owner.api.post("/api/staff", {
        headers: owner.headers(),
        data: {
          username: "SecSessionTester",
          email,
          phone: "9822334455",
          password: "TempPass123!",
          role: "cashier",
        },
      });
      expect(createRes.status()).toBe(201);
      tempStaffId = (await createRes.json()).data.user.id;

      // 2. Logout revokes accessToken immediately via tokenVersion bump
      const s1 = await createSignedInApi(playwrightRequest, email, "TempPass123!", BASE_API);
      const s1Cookies = (await s1.api.storageState()).cookies;
      const oldAccess = s1Cookies.find((c) => c.name === "accessToken")?.value;
      expect(oldAccess).toBeTruthy();

      const logoutRes = await s1.api.post("/api/auth/logout", { headers: s1.headers() });
      expect(logoutRes.status()).toBe(200);

      const replayAfterLogout = await replay.get("/api/auth/me", {
        headers: { Cookie: `accessToken=${oldAccess}` },
      });
      expect(replayAfterLogout.status()).toBe(401);
      expect((await replayAfterLogout.json()).code).toBe("TOKEN_REVOKED");
      await s1.api.dispose();

      // 3. Changing password in session A revokes parallel session B (and >128 chars rejected)
      const sA = await createSignedInApi(playwrightRequest, email, "TempPass123!", BASE_API);
      const sB = await createSignedInApi(playwrightRequest, email, "TempPass123!", BASE_API);

      const longPw = await sA.api.put("/api/auth/change-password", {
        headers: sA.headers(),
        data: { currentPassword: "TempPass123!", newPassword: "X".repeat(129) },
      });
      expect(longPw.status()).toBe(400);

      const changePw = await sA.api.put("/api/auth/change-password", {
        headers: sA.headers(),
        data: { currentPassword: "TempPass123!", newPassword: "NewTempPass123!" },
      });
      expect(changePw.status()).toBe(200);

      const sBMe = await sB.api.get("/api/auth/me");
      expect(sBMe.status()).toBe(401);
      const sBRefresh = await sB.api.post("/api/auth/refresh", { headers: sB.headers() });
      expect(sBRefresh.status()).toBe(401);
      await sA.api.dispose();
      await sB.api.dispose();

      // 4. Refresh token rotation reuse detection revokes entire token family
      const sRot = await createSignedInApi(playwrightRequest, email, "NewTempPass123!", BASE_API);
      const rotCookies1 = (await sRot.api.storageState()).cookies;
      const r1 = rotCookies1.find((c) => c.name === "refreshToken")?.value;
      const xsrf1 = rotCookies1.find((c) => c.name === "XSRF-TOKEN")?.value;
      expect(r1).toBeTruthy();

      const rotated = await sRot.api.post("/api/auth/refresh", { headers: sRot.headers() });
      expect(rotated.status()).toBe(200);

      const reuseRes = await replay.post("/api/auth/refresh", {
        headers: {
          Cookie: `refreshToken=${r1}; XSRF-TOKEN=${xsrf1}`,
          "X-CSRF-Token": xsrf1,
        },
      });
      expect(reuseRes.status()).toBe(401);
      expect((await reuseRes.json()).code).toBe("REFRESH_TOKEN_REUSED");

      // Subsequent use of rotated token R2 must fail because entire family was revoked
      const r2Csrf = await fetchCsrfToken(sRot.api);
      const afterReuse = await sRot.api.post("/api/auth/refresh", { headers: { "X-CSRF-Token": r2Csrf } });
      expect(afterReuse.status()).toBe(401);
      await sRot.api.dispose();
    } finally {
      if (tempStaffId) {
        await owner.api.delete(`/api/staff/${tempStaffId}`, { headers: owner.headers() }).catch(() => {});
        await queryMasterDb("DELETE FROM users WHERE id = ?", [tempStaffId]).catch(() => {});
      }
      await replay.dispose();
      await owner.api.dispose();
    }
  });

  test("closed signup, honeypot, and disposable email protections enforce validation", async () => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE_API });
    try {
      const closed = await anon.post("/api/auth/register", {
        data: {
          shopName: "Blocked Shop",
          username: "Blocked",
          email: "valid@business-example.org",
          password: "Password123!",
        },
      });
      expect(closed.status()).toBe(403);
      expect((await closed.json()).code).toBe("SIGNUP_CLOSED");

      const honeypot = await anon.post("/api/auth/register", {
        data: {
          shopName: "Bot Shop",
          username: "Bot",
          email: "bot@business-example.org",
          password: "Password123!",
          hp_company_field: "spam-bot",
          inviteCode: "Beta@2026",
        },
      });
      expect(honeypot.status()).toBe(400);
      expect((await honeypot.json()).message).toMatch(/Spam registration rejected/i);

      const disposable = await anon.post("/api/auth/register", {
        data: {
          shopName: "Temp Shop",
          username: "Temp",
          email: "tempuser@mailinator.com",
          password: "Password123!",
          inviteCode: "Beta@2026",
        },
      });
      expect(disposable.status()).toBe(400);
      expect((await disposable.json()).message).toMatch(/Disposable and temporary email addresses are not allowed/i);
    } finally {
      await anon.dispose();
    }
  });
});
