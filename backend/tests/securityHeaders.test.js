const assert = require("assert");
const { buildContentSecurityPolicy, securityHeaders } = require("../middleware/security");

const check = (name, fn) => {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (error) {
    console.error(`✗ ${name}\n  ${error.message}`);
    process.exitCode = 1;
  }
};

check("CSP limits scripts and configures exact external API origins", () => {
  const policy = buildContentSecurityPolicy({
    CSP_CONNECT_SRC: "https://api.example.com, http://localhost:5000",
  });
  const directives = Object.fromEntries(
    policy.split("; ").map((directive) => {
      const [name, ...values] = directive.split(" ");
      return [name, values];
    }),
  );

  assert.deepStrictEqual(directives["script-src"], [
    "'self'",
    "https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js",
  ]);
  assert(directives["connect-src"].includes("https://api.example.com"));
  assert(directives["connect-src"].includes("http://localhost:5000"));
  assert.deepStrictEqual(directives["object-src"], ["'none'"]);
  assert.deepStrictEqual(directives["style-src-attr"], ["'unsafe-inline'"]);
});

check("CSP rejects non-origin or wildcard API sources", () => {
  assert.throws(
    () => buildContentSecurityPolicy({ CSP_CONNECT_SRC: "https://api.example.com/path" }),
    /exact HTTP\(S\) origins/,
  );
  assert.throws(
    () => buildContentSecurityPolicy({ CSP_CONNECT_SRC: "*" }),
    /Invalid CSP_CONNECT_SRC origin/,
  );
});

check("security middleware sends CSP and preserves existing security headers", () => {
  const previousConnectSrc = process.env.CSP_CONNECT_SRC;
  delete process.env.CSP_CONNECT_SRC;
  const headers = {};
  try {
    securityHeaders(
      { path: "/api/health", secure: true, headers: { "x-forwarded-proto": "https" } },
      { setHeader: (name, value) => { headers[name] = value; } },
      () => {},
    );
  } finally {
    if (previousConnectSrc === undefined) delete process.env.CSP_CONNECT_SRC;
    else process.env.CSP_CONNECT_SRC = previousConnectSrc;
  }

  assert(headers["Content-Security-Policy"].includes("default-src 'self'"));
  assert.strictEqual(headers["X-Content-Type-Options"], "nosniff");
  assert.strictEqual(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.strictEqual(headers["Cache-Control"], "no-store");
  assert.strictEqual(headers["Strict-Transport-Security"], "max-age=15552000; includeSubDomains");
});
