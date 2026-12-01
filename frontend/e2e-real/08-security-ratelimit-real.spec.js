const path = require("path");
const { spawn } = require("child_process");
const { test, expect, request: playwrightRequest } = require("@playwright/test");
const { queryMasterDb } = require("./helpers/realHelpers");

const RL_PORT = 5001;
const RL_BASE = `http://127.0.0.1:${RL_PORT}`;

async function waitForHealth(url, timeoutMs = 30000) {
  const start = Date.now();
  const ctx = await playwrightRequest.newContext();
  try {
    while (Date.now() - start < timeoutMs) {
      try {
        const res = await ctx.get(`${url}/api/health`);
        if (res.status() === 200) return;
      } catch {
        // Server still booting
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error(`Timed out waiting for ${url}/api/health`);
  } finally {
    await ctx.dispose();
  }
}

test.describe("08. Security: Real Backend Rate Limiting (Isolated Port 5001)", () => {
  test("login brute-force limit, per-email bucket isolation, signup limiter & reset limiter enforce 429", async () => {
    const backendDir = path.resolve(__dirname, "../../backend");
    let logs = "";
    const child = spawn(process.execPath, ["server.js"], {
      cwd: backendDir,
      env: {
        ...process.env,
        E2E_MODE: "true",
        PORT: String(RL_PORT),
        NODE_ENV: "development",
        DISABLE_RATE_LIMIT: "false",
        LOGIN_RATE_LIMIT: "3",
        SIGNUP_RATE_LIMIT: "2",
        PASSWORD_RESET_RATE_LIMIT: "2",
        API_RATE_LIMIT: "600",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (d) => {
      logs += d.toString();
    });
    child.stderr.on("data", (d) => {
      logs += d.toString();
    });

    const api = await playwrightRequest.newContext({ baseURL: RL_BASE });
    try {
      await queryMasterDb("DELETE FROM rate_limit_buckets").catch(() => {});
      await waitForHealth(RL_BASE);

      // 1. Login rate limit: 3 allowed per (IP, email), 4th returns 429 RATE_LIMITED with Retry-After
      const emailA = `rl-user-a-${Date.now()}@freshmart.com`;
      const emailB = `rl-user-b-${Date.now()}@freshmart.com`;

      for (let i = 1; i <= 3; i++) {
        const r = await api.post("/api/auth/login", { data: { email: emailA, password: "wrong" } });
        expect(r.status(), `login attempt ${i}`).toBe(401);
        expect(r.headers()["x-ratelimit-limit"]).toBe("3");
        expect(r.headers()["x-ratelimit-remaining"]).toBe(String(3 - i));
      }

      const blockedLogin = await api.post("/api/auth/login", { data: { email: emailA, password: "wrong" } });
      expect(blockedLogin.status()).toBe(429);
      const blockedJson = await blockedLogin.json();
      expect(blockedJson.code).toBe("RATE_LIMITED");
      expect(blockedJson.retryAfter).toBeGreaterThanOrEqual(1);
      expect(Number(blockedLogin.headers()["retry-after"])).toBeGreaterThanOrEqual(1);

      // Per-(IP, email) isolation: different email B is still allowed through to password check (401)
      const otherEmailAttempt = await api.post("/api/auth/login", { data: { email: emailB, password: "wrong" } });
      expect(otherEmailAttempt.status()).toBe(401);

      // 2. Signup limiter: 2 calls permitted, 3rd returns 429
      for (let i = 1; i <= 2; i++) {
        const r = await api.post("/api/auth/validate-invite", { data: { inviteCode: "wrong" } });
        expect(r.status()).toBe(403);
      }
      const blockedSignup = await api.post("/api/auth/validate-invite", { data: { inviteCode: "wrong" } });
      expect(blockedSignup.status()).toBe(429);
      expect((await blockedSignup.json()).code).toBe("RATE_LIMITED");

      // 3. Password reset limiter: 2 calls permitted per (IP, email), 3rd returns 429
      const resetEmail = `rl-reset-${Date.now()}@freshmart.com`;
      for (let i = 1; i <= 2; i++) {
        const r = await api.post("/api/auth/forgot-password", { data: { email: resetEmail } });
        expect([200, 503]).toContain(r.status());
      }
      const blockedReset = await api.post("/api/auth/forgot-password", { data: { email: resetEmail } });
      expect(blockedReset.status()).toBe(429);
      expect((await blockedReset.json()).code).toBe("RATE_LIMITED");
    } catch (err) {
      err.message += `\n--- Backend 5001 logs ---\n${logs}`;
      throw err;
    } finally {
      await api.dispose();
      await queryMasterDb("DELETE FROM rate_limit_buckets").catch(() => {});
      if (!child.killed) {
        child.kill("SIGTERM");
        await new Promise((resolve) => {
          const t = setTimeout(() => {
            try {
              child.kill("SIGKILL");
            } catch {}
            resolve();
          }, 3000);
          child.once("exit", () => {
            clearTimeout(t);
            resolve();
          });
        });
      }
    }
  });
});
