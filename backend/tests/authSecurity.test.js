// tests/authSecurity.test.js — Automated test suite for HTTP-only cookies, tokenVersion, rotation, reuse detection, CSRF, and production password enforcement
const assert = require("assert");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "super_secret_test_key_at_least_32_chars_long_12345";
process.env.JWT_REFRESH_SECRET = "super_secret_refresh_test_key_at_least_32_chars_long_12345";
process.env.NODE_ENV = "test";

const {
  signAccessToken,
  signRefreshToken,
  hashToken,
  setAuthCookies,
  clearAuthCookies,
  protect,
} = require("../middleware/auth");
const { verifyCsrf, generateCsrfToken, setCsrfCookie } = require("../middleware/csrf");
const settingsMod = require("../utils/settings");

let passed = 0;
const check = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`\n✗ ${name}\n  ${err.message}\n`);
    process.exitCode = 1;
  }
};

// Mock Response
const createMockRes = () => {
  const cookies = {};
  const clearedCookies = [];
  const headers = {};
  let statusCode = 200;
  let jsonBody = null;

  const res = {
    cookie: (name, val, opts) => {
      cookies[name] = { val, opts };
      return res;
    },
    clearCookie: (name, opts) => {
      clearedCookies.push({ name, opts });
      delete cookies[name];
      return res;
    },
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (body) => {
      jsonBody = body;
      return res;
    },
    setHeader: (name, value) => {
      headers[name] = value;
      return res;
    },
    getCookies: () => cookies,
    getCleared: () => clearedCookies,
    getHeaders: () => headers,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
  };
  return res;
};

(async () => {
  console.log("Starting Auth Security Test Suite...\n");

  // 1. Access Token Payload & Expiry
  await check("Access token payload contains id, shopId, and tokenVersion", () => {
    const user = { id: 42, shopId: 7, tokenVersion: 3 };
    const token = signAccessToken(user);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(decoded.id, 42);
    assert.equal(decoded.shopId, 7);
    assert.equal(decoded.tokenVersion, 3);
  });

  // 2. Refresh Token Payload
  await check("Refresh token payload contains id, family, and tokenVersion", () => {
    const user = { id: 42, shopId: 7, tokenVersion: 5 };
    const family = "fam-abc-123";
    const token = signRefreshToken(user, family);
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    assert.equal(decoded.id, 42);
    assert.equal(decoded.family, family);
    assert.equal(decoded.tokenVersion, 5);
  });

  // 3. Cookie Configuration (HTTP-only, Lax, Secure check)
  await check("setAuthCookies sets secure HTTP-only cookies without body exposure", async () => {
    const res = createMockRes();
    const user = { id: 10, shopId: 2, tokenVersion: 1 };
    
    // Stub RefreshToken.create
    const { RefreshToken } = require("../models/master");
    const origCreate = RefreshToken.create;
    let savedRecord = null;
    RefreshToken.create = async (data) => {
      savedRecord = data;
      return data;
    };

    try {
      await setAuthCookies(res, user);
      const cookies = res.getCookies();

      // Access Token Cookie
      assert(cookies.accessToken, "accessToken cookie must exist");
      assert.strictEqual(cookies.accessToken.opts.httpOnly, true, "accessToken must be httpOnly");
      assert.strictEqual(cookies.accessToken.opts.sameSite, "lax", "accessToken must have sameSite=lax");
      assert.strictEqual(cookies.accessToken.opts.secure, false, "development cookies should not require HTTPS");
      assert.strictEqual(cookies.accessToken.opts.path, "/", "accessToken must have path=/");
      assert.strictEqual(cookies.accessToken.opts.maxAge, 15 * 60 * 1000, "accessToken maxAge must be 15m");

      // Refresh Token Cookie
      assert(cookies.refreshToken, "refreshToken cookie must exist");
      assert.strictEqual(cookies.refreshToken.opts.httpOnly, true, "refreshToken must be httpOnly");
      assert.strictEqual(cookies.refreshToken.opts.path, "/api/auth", "refreshToken must be restricted to /api/auth");
      assert.strictEqual(cookies.refreshToken.opts.maxAge, 7 * 24 * 60 * 60 * 1000, "refreshToken maxAge must be 7d");

      // CSRF Token Cookie
      assert(cookies["XSRF-TOKEN"], "XSRF-TOKEN cookie must exist");
      assert.strictEqual(cookies["XSRF-TOKEN"].opts.httpOnly, false, "XSRF-TOKEN must be readable by JS");
      assert.strictEqual(res.getHeaders()["X-CSRF-Token"], cookies["XSRF-TOKEN"].val);

      // Database Record
      assert(savedRecord, "RefreshToken must be recorded in DB");
      assert.equal(savedRecord.userId, 10);
      assert.equal(savedRecord.isRevoked, false);
      assert.equal(savedRecord.tokenHash, hashToken(cookies.refreshToken.val));
    } finally {
      RefreshToken.create = origCreate;
    }
  });

  // 4. Cookie Clearing
  await check("clearAuthCookies clears accessToken, refreshToken, XSRF-TOKEN, and admin tokens", () => {
    const res = createMockRes();
    clearAuthCookies(res);
    const cleared = res.getCleared();
    const names = cleared.map((c) => c.name);
    assert(names.includes("accessToken"), "Must clear accessToken");
    assert(names.includes("refreshToken"), "Must clear refreshToken");
    assert(names.includes("XSRF-TOKEN"), "Must clear XSRF-TOKEN");
    assert(names.includes("adminAccessToken"), "Must clear adminAccessToken");
    assert(names.includes("adminRefreshToken"), "Must clear adminRefreshToken");
  });

  // 5. CSRF Protection
  await check("CSRF middleware allows safe methods (GET, HEAD, OPTIONS)", () => {
    const req = { method: "GET" };
    const res = createMockRes();
    let calledNext = false;
    verifyCsrf(req, res, () => {
      calledNext = true;
    });
    assert.strictEqual(calledNext, true, "GET requests must pass CSRF");
  });

  await check("CSRF middleware blocks cookie-authenticated mutations missing CSRF header", () => {
    const req = {
      method: "POST",
      cookies: { accessToken: "some.cookie.val", "XSRF-TOKEN": "valid-token-123" },
      headers: {},
    };
    const res = createMockRes();
    let calledNext = false;
    verifyCsrf(req, res, () => {
      calledNext = true;
    });
    assert.strictEqual(calledNext, false, "Must block request without CSRF header");
    assert.strictEqual(res.getStatus(), 403);
    assert.strictEqual(res.getBody().code, "CSRF_MISSING");
  });

  await check("CSRF middleware blocks cookie-authenticated mutations with mismatched token", () => {
    const req = {
      method: "POST",
      cookies: { accessToken: "some.cookie.val", "XSRF-TOKEN": "token-aaa" },
      headers: { "x-xsrf-token": "token-bbb" },
    };
    const res = createMockRes();
    let calledNext = false;
    verifyCsrf(req, res, () => {
      calledNext = true;
    });
    assert.strictEqual(calledNext, false, "Must block mismatched CSRF token");
    assert.strictEqual(res.getStatus(), 403);
    assert.strictEqual(res.getBody().code, "CSRF_INVALID");
  });

  await check("CSRF middleware allows cookie-authenticated mutations with matching token", () => {
    const token = generateCsrfToken();
    const req = {
      method: "POST",
      cookies: { accessToken: "some.cookie.val", "XSRF-TOKEN": token },
      headers: { "x-xsrf-token": token },
    };
    const res = createMockRes();
    let calledNext = false;
    verifyCsrf(req, res, () => {
      calledNext = true;
    });
    assert.strictEqual(calledNext, true, "Must allow matching CSRF token");
  });

  await check("CSRF middleware rejects requests from untrusted cross-domain origins", () => {
    const previousEnv = { NODE_ENV: process.env.NODE_ENV, CORS_ORIGIN: process.env.CORS_ORIGIN };
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://app.example.com";
    try {
      const req = {
        method: "POST",
        headers: { origin: "https://attacker.example.net" },
        cookies: { accessToken: "some.cookie.val" },
      };
      const res = createMockRes();
      let calledNext = false;
      verifyCsrf(req, res, () => {
        calledNext = true;
      });
      assert.strictEqual(calledNext, false);
      assert.strictEqual(res.getStatus(), 403);
      assert.strictEqual(res.getBody().code, "CSRF_ORIGIN");
    } finally {
      if (previousEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv.NODE_ENV;
      if (previousEnv.CORS_ORIGIN === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = previousEnv.CORS_ORIGIN;
    }
  });

  await check("CSRF middleware allows same-origin production requests without CORS_ORIGIN", () => {
    const previousEnv = { NODE_ENV: process.env.NODE_ENV, CORS_ORIGIN: process.env.CORS_ORIGIN };
    process.env.NODE_ENV = "production";
    delete process.env.CORS_ORIGIN;
    try {
      const token = generateCsrfToken();
      const req = {
        method: "POST",
        protocol: "https",
        headers: { origin: "https://app.example.com", host: "app.example.com", "x-xsrf-token": token },
        cookies: { accessToken: "some.cookie.val", "XSRF-TOKEN": token },
      };
      const res = createMockRes();
      let calledNext = false;
      verifyCsrf(req, res, () => {
        calledNext = true;
      });
      assert.strictEqual(calledNext, true);
    } finally {
      if (previousEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv.NODE_ENV;
      if (previousEnv.CORS_ORIGIN === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = previousEnv.CORS_ORIGIN;
    }
  });

  await check("CSRF middleware allows allowlisted cross-domain requests with a matching token", () => {
    const previousEnv = { NODE_ENV: process.env.NODE_ENV, CORS_ORIGIN: process.env.CORS_ORIGIN };
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://app.example.com";
    try {
      const token = generateCsrfToken();
      const req = {
        method: "POST",
        protocol: "https",
        headers: { origin: "https://app.example.com", host: "api.example.net", "x-xsrf-token": token },
        cookies: { accessToken: "some.cookie.val", "XSRF-TOKEN": token },
      };
      const res = createMockRes();
      let calledNext = false;
      verifyCsrf(req, res, () => {
        calledNext = true;
      });
      assert.strictEqual(calledNext, true);
    } finally {
      if (previousEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv.NODE_ENV;
      if (previousEnv.CORS_ORIGIN === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = previousEnv.CORS_ORIGIN;
    }
  });

  await check("production auth cookies support cross-domain credentials", async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const res = createMockRes();
    const { RefreshToken } = require("../models/master");
    const origCreate = RefreshToken.create;
    RefreshToken.create = async (data) => data;
    try {
      await setAuthCookies(res, { id: 11, shopId: 3, tokenVersion: 0 });
      const cookies = res.getCookies();
      ["accessToken", "refreshToken", "XSRF-TOKEN"].forEach((name) => {
        assert.strictEqual(cookies[name].opts.sameSite, "none");
        assert.strictEqual(cookies[name].opts.secure, true);
      });
      clearAuthCookies(res);
      res.getCleared().forEach(({ opts }) => {
        assert.strictEqual(opts.sameSite, "none");
        assert.strictEqual(opts.secure, true);
      });
    } finally {
      RefreshToken.create = origCreate;
      if (previousEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv;
    }
  });

  // 6. Token Revocation via tokenVersion in protect Middleware
  await check("protect middleware rejects access token when tokenVersion has changed", async () => {
    const { User } = require("../models/master");
    const origFindByPk = User.findByPk;

    // Simulate user in DB with incremented tokenVersion: 2
    User.findByPk = async () => ({
      id: 99,
      shopId: 1,
      isActive: true,
      tokenVersion: 2, // User changed password!
      shop: { id: 1, isActive: true },
    });

    try {
      // Token was issued when tokenVersion was 1
      const oldToken = jwt.sign(
        { id: 99, shopId: 1, tokenVersion: 1 },
        process.env.JWT_SECRET,
        { expiresIn: "15m" }
      );

      const req = { cookies: { accessToken: oldToken }, headers: {} };
      const res = createMockRes();
      let calledNext = false;

      await protect(req, res, () => {
        calledNext = true;
      });

      assert.strictEqual(calledNext, false, "Must not allow revoked token");
      assert.strictEqual(res.getStatus(), 401);
      assert.strictEqual(res.getBody().code, "TOKEN_REVOKED");
    } finally {
      User.findByPk = origFindByPk;
    }
  });

  await check("protect selects the tenant from the authenticated user, not request-supplied IDs", async () => {
    const { User } = require("../models/master");
    const tenantManager = require("../tenant/tenantManager");
    const authPath = require.resolve("../middleware/auth");
    const previousAuthModule = require.cache[authPath];
    const originalFindByPk = User.findByPk;
    const originalGetTenant = tenantManager.getTenant;
    const shopA = { id: 1, isActive: true, subscriptionEnds: null };
    const tenantA = { models: { business: "A" } };
    let selectedShop = null;

    User.findByPk = async (id) => ({
      id,
      shopId: 1,
      isActive: true,
      isSuperAdmin: false,
      tokenVersion: 0,
      shop: shopA,
    });
    tenantManager.getTenant = async (shop) => {
      selectedShop = shop;
      return tenantA;
    };
    delete require.cache[authPath];

    try {
      const { protect: tenantProtect } = require("../middleware/auth");
      const token = jwt.sign(
        { id: 99, shopId: 2, tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "15m" },
      );
      const req = {
        body: { shopId: 2 },
        cookies: { accessToken: token },
        headers: { "x-tenant-id": "2" },
        params: { shopId: "2" },
        query: { shopId: "2" },
      };
      const res = createMockRes();
      let calledNext = false;

      await tenantProtect(req, res, () => {
        calledNext = true;
      });

      assert.strictEqual(calledNext, true);
      assert.strictEqual(selectedShop, shopA);
      assert.strictEqual(req.shopId, 1);
      assert.strictEqual(req.tenant, tenantA);
      assert.strictEqual(req.db, tenantA.models);
    } finally {
      User.findByPk = originalFindByPk;
      tenantManager.getTenant = originalGetTenant;
      delete require.cache[authPath];
      if (previousAuthModule) require.cache[authPath] = previousAuthModule;
    }
  });

  // 7. Refresh Token Rotation & Reuse Detection
  await check("Refresh token rotation invalidates old token and issues new in same family", async () => {
    const { RefreshToken, User } = require("../models/master");
    const origFindOne = RefreshToken.findOne;
    const origCreate = RefreshToken.create;
    const origUserFind = User.findByPk;
    const origGetPlatformSettings = settingsMod.getPlatformSettings;

    const family = "fam-test-rotation";
    const initialToken = jwt.sign(
      { id: 77, family, tokenVersion: 0 },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: "7d" }
    );
    const initialHash = hashToken(initialToken);

    let isRevokedInDb = false;
    RefreshToken.findOne = async ({ where }) => {
      if (where.tokenHash === initialHash) {
        return {
          id: 1,
          userId: 77,
          tokenHash: initialHash,
          family,
          isRevoked: isRevokedInDb,
          expiresAt: new Date(Date.now() + 86400000),
          save: async function () {
            isRevokedInDb = this.isRevoked;
          },
        };
      }
      return null;
    };

    RefreshToken.create = async (data) => data;
    settingsMod.getPlatformSettings = async () => ({ plans: { free: {} } });

    User.findByPk = async () => ({
      id: 77,
      shopId: 1,
      isActive: true,
      tokenVersion: 0,
      shop: { id: 1, isActive: true },
      toSafeJSON: () => ({ id: 77 }),
    });

    try {
      const { refresh } = require("../controllers/authController");
      const req = { cookies: { refreshToken: initialToken } };
      const res = createMockRes();

      await refresh(req, res);

      assert.strictEqual(res.getStatus(), 200);
      assert.strictEqual(isRevokedInDb, true, "Initial token must be marked isRevoked in DB");
      
      const newCookies = res.getCookies();
      assert(newCookies.refreshToken, "New rotated refresh token cookie must be issued");
      assert.notEqual(newCookies.refreshToken.val, initialToken, "Rotated token must be different from initial");

      // Verify the new token belongs to the SAME family
      const decodedNew = jwt.verify(newCookies.refreshToken.val, process.env.JWT_REFRESH_SECRET);
      assert.strictEqual(decodedNew.family, family, "Rotated token must remain in the same family");
    } finally {
      RefreshToken.findOne = origFindOne;
      RefreshToken.create = origCreate;
      User.findByPk = origUserFind;
      settingsMod.getPlatformSettings = origGetPlatformSettings;
    }
  });

  // 8. Refresh Token Reuse Detection
  await check("Refresh token reuse detection revokes session family and rejects request", async () => {
    const { RefreshToken, User } = require("../models/master");
    const origFindOne = RefreshToken.findOne;
    const origUpdate = RefreshToken.update;
    const origUserIncrement = User.increment;

    const family = "fam-stolen-token";
    const reusedToken = jwt.sign(
      { id: 88, family, tokenVersion: 0 },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: "7d" }
    );
    const reusedHash = hashToken(reusedToken);

    // Stolen/reused token is ALREADY marked isRevoked: true in DB
    RefreshToken.findOne = async () => ({
      id: 5,
      userId: 88,
      tokenHash: reusedHash,
      family,
      isRevoked: true, // Already consumed!
      expiresAt: new Date(Date.now() + 86400000),
    });

    let revokedFamily = null;
    RefreshToken.update = async (vals, { where }) => {
      if (where.family) revokedFamily = where.family;
      return [1];
    };

    let userRevoked = null;
    User.increment = async (field, { where }) => {
      userRevoked = where.id;
      return [1];
    };

    try {
      const { refresh } = require("../controllers/authController");
      const req = { cookies: { refreshToken: reusedToken } };
      const res = createMockRes();

      let threw = false;
      try {
        await refresh(req, res);
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 401);
        assert.strictEqual(err.code, "REFRESH_TOKEN_REUSED");
      }

      assert.strictEqual(threw, true, "Must throw 401 on refresh token reuse");
      assert.strictEqual(revokedFamily, family, "Must revoke the entire token family");
      assert.strictEqual(userRevoked, 88, "Must increment tokenVersion for the affected user");
    } finally {
      RefreshToken.findOne = origFindOne;
      RefreshToken.update = origUpdate;
      User.increment = origUserIncrement;
    }
  });

  // ── assertAdminPasswordSecurity Tests ────────────────────────────────────────
  // These are pure-unit tests that never touch the DB — they just validate the
  // function's behaviour under different env combinations.
  const { assertAdminPasswordSecurity } = require("../server");

  // 12. Production — no ADMIN_PASSWORD set
  await check("assertAdminPasswordSecurity throws in production without ADMIN_PASSWORD", () => {
    assert.throws(
      () => assertAdminPasswordSecurity({ NODE_ENV: "production" }),
      /ADMIN_PASSWORD is required in production/i
    );
  });

  // 13. Production — ADMIN_PASSWORD is the well-known default
  await check("assertAdminPasswordSecurity throws in production with default password 'admin123'", () => {
    assert.throws(
      () => assertAdminPasswordSecurity({ NODE_ENV: "production", ADMIN_PASSWORD: "admin123" }),
      /common default password/i
    );
  });

  // 14. Production — ADMIN_PASSWORD is another common weak value
  await check("assertAdminPasswordSecurity throws in production with common password 'password'", () => {
    assert.throws(
      () => assertAdminPasswordSecurity({ NODE_ENV: "production", ADMIN_PASSWORD: "password" }),
      /common default password/i
    );
  });

  // 15. Production — ADMIN_PASSWORD is too short
  await check("assertAdminPasswordSecurity throws in production when ADMIN_PASSWORD length < 8", () => {
    assert.throws(
      () => assertAdminPasswordSecurity({ NODE_ENV: "production", ADMIN_PASSWORD: "short" }),
      /at least 8 characters/i
    );
  });

  // 16. Production — strong password → should not throw
  await check("assertAdminPasswordSecurity passes in production with a strong ADMIN_PASSWORD", () => {
    assert.doesNotThrow(() =>
      assertAdminPasswordSecurity({ NODE_ENV: "production", ADMIN_PASSWORD: "Str0ng&UniqueP@ss!" })
    );
  });

  // 17. Development — no ADMIN_PASSWORD set → should not throw (dev mode is permissive)
  await check("assertAdminPasswordSecurity passes in development without ADMIN_PASSWORD", () => {
    assert.doesNotThrow(() =>
      assertAdminPasswordSecurity({ NODE_ENV: "development" })
    );
  });

  // 18. Development — weak password is allowed (just warns at runtime)
  await check("assertAdminPasswordSecurity passes in development with weak ADMIN_PASSWORD", () => {
    assert.doesNotThrow(() =>
      assertAdminPasswordSecurity({ NODE_ENV: "development", ADMIN_PASSWORD: "admin123" })
    );
  });

  await check("CSRF middleware enforces token when admin impersonation cookies are present", () => {
    const reqMissing = {
      method: "POST",
      cookies: { adminAccessToken: "admin.cookie.val", "XSRF-TOKEN": "valid-token" },
      headers: {},
    };
    const resMissing = createMockRes();
    let called = false;
    verifyCsrf(reqMissing, resMissing, () => {
      called = true;
    });
    assert.strictEqual(called, false);
    assert.strictEqual(resMissing.getStatus(), 403);
    assert.strictEqual(resMissing.getBody().code, "CSRF_MISSING");

    const reqValid = {
      method: "POST",
      cookies: { adminAccessToken: "admin.cookie.val", "XSRF-TOKEN": "valid-token" },
      headers: { "x-xsrf-token": "valid-token" },
    };
    const resValid = createMockRes();
    let allowed = false;
    verifyCsrf(reqValid, resValid, () => {
      allowed = true;
    });
    assert.strictEqual(allowed, true);
  });

  await check("logout revokes user tokens and increments tokenVersion even when only accessToken is present", async () => {
    const { RefreshToken, User } = require("../models/master");
    const origRefreshUpdate = RefreshToken.update;
    const origUserIncrement = User.increment;
    const incrementedUsers = [];
    let revokedWhere = null;

    RefreshToken.update = async (vals, { where }) => {
      revokedWhere = where;
      return [1];
    };
    User.increment = async (field, { where }) => {
      incrementedUsers.push({ field, id: where.id });
      return [1];
    };

    try {
      const { logout } = require("../controllers/authController");
      const accessToken = signAccessToken({ id: 55, shopId: 1, tokenVersion: 0 });
      const req = { cookies: { accessToken }, headers: {} };
      const res = createMockRes();
      await logout(req, res);
      assert.strictEqual(res.getStatus(), 200);
      assert.deepStrictEqual(revokedWhere, { userId: 55 });
      assert.deepStrictEqual(incrementedUsers, [{ field: "tokenVersion", id: 55 }]);
      assert(res.getCleared().some((c) => c.name === "accessToken"));
    } finally {
      RefreshToken.update = origRefreshUpdate;
      User.increment = origUserIncrement;
    }
  });

  await check("changePassword rejects passwords exceeding 128 characters", async () => {
    const { changePassword } = require("../controllers/authController");
    let caught = null;
    await changePassword(
      { user: { id: 1 }, body: { currentPassword: "oldpass", newPassword: "x".repeat(129) } },
      createMockRes(),
      (err) => {
        caught = err;
      },
    );
    assert.strictEqual(caught?.statusCode, 400);
    assert.match(caught?.message || "", /128/);
  });

  console.log(`\nAll ${passed} Auth Security tests passed successfully! ✔`);
})();
