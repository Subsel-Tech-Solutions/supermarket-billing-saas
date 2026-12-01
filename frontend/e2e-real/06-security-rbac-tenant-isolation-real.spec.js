const { test, expect, request: playwrightRequest } = require("@playwright/test");
const { realSignIn, createSignedInApi, queryDb, queryMasterDb } = require("./helpers/realHelpers");

const BASE_API = "http://127.0.0.1:5000";

test.describe("06. Security: RBAC, Profit Redaction & Multi-Tenant Isolation (Real Backend)", () => {
  test("cashier UI routes and backend endpoints enforce 403 boundaries", async ({ page }) => {
    await realSignIn(page, "cashier@freshmart.com", "admin123");
    await expect(page).toHaveURL(/\/billing$/);

    for (const label of ["Dashboard", "Stock", "Reports", "Staff"]) {
      await expect(page.locator("nav").getByRole("link", { name: label })).toHaveCount(0);
    }

    for (const restricted of ["/dashboard", "/stock", "/reports", "/staff", "/admin"]) {
      await page.goto(restricted);
      await expect(page).toHaveURL(/\/billing$/);
    }

    const cashier = await createSignedInApi(playwrightRequest, "cashier@freshmart.com", "admin123", BASE_API);
    try {
      const posSettings = await cashier.api.get("/api/settings/pos");
      expect(posSettings.status()).toBe(200);

      for (const [label, method, url, data] of [
        ["reportsDashboard", "get", "/api/reports/dashboard"],
        ["reportsSales", "get", "/api/reports/sales"],
        ["reportsProfit", "get", "/api/reports/profit"],
        ["staffList", "get", "/api/staff"],
        ["settingsRead", "get", "/api/settings"],
        ["settingsWrite", "put", "/api/settings", { businessName: "Hack" }],
        ["productCreate", "post", "/api/products", { name: "Hack", price: 10 }],
        ["productBulk", "post", "/api/products/bulk-import", { products: [{ name: "Hack", price: 10 }] }],
        ["productStock", "patch", "/api/products/1/stock", { operation: "add", quantity: 1 }],
        ["productEdit", "put", "/api/products/1", { price: 1 }],
        ["productDelete", "delete", "/api/products/1"],
        ["customerDelete", "delete", "/api/customers/1"],
        ["customerPoints", "post", "/api/customers/1/points", { points: 100 }],
        ["customerCreateCredit", "post", "/api/customers", { name: "CreditHack", phone: "9812345670", creditLimit: 5000 }],
        ["customerUpdateCredit", "put", "/api/customers/1", { creditLimit: 9999 }],
        ["adminStats", "get", "/api/admin/stats"],
      ]) {
        const res = await cashier.api[method](url, {
          headers: method === "get" ? {} : cashier.headers(),
          ...(data ? { data } : {}),
        });
        expect(res.status(), `cashier check ${label}`).toBe(403);
      }
    } finally {
      await cashier.api.dispose();
    }
  });

  test("manager RBAC blocks /staff, /reports/profit, and redacts profit/cost fields across reports", async ({ page }) => {
    await realSignIn(page, "manager@freshmart.com", "admin123");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Today's gross profit")).toHaveCount(0);
    await expect(page.getByText("Month net profit")).toHaveCount(0);
    await expect(page.getByText("Supplier payable")).toHaveCount(0);

    await page.goto("/staff");
    await expect(page).toHaveURL(/\/billing$/);

    await page.goto("/reports");
    await expect(page.getByRole("tab", { name: "Profit & Loss" })).toHaveCount(0);
    await page.getByRole("tab", { name: /Products/i }).click();
    await expect(page.getByRole("columnheader", { name: "Profit" })).toHaveCount(0);
    await page.getByRole("tab", { name: /Stock movement/i }).click();
    await expect(page.getByRole("columnheader", { name: "Stock value" })).toHaveCount(0);

    const manager = await createSignedInApi(playwrightRequest, "manager@freshmart.com", "admin123", BASE_API);
    try {
      expect((await manager.api.get("/api/reports/profit")).status()).toBe(403);
      expect((await manager.api.get("/api/staff")).status()).toBe(403);
      expect((await manager.api.put("/api/settings", { headers: manager.headers(), data: { businessName: "M" } })).status()).toBe(403);
      expect((await manager.api.get("/api/admin/stats")).status()).toBe(403);

      const dash = (await (await manager.api.get("/api/reports/dashboard")).json()).data;
      expect(dash.canSeeProfit).toBe(false);
      expect(dash.today.profit).toBeNull();
      expect(dash.month.profit).toBeNull();
      expect(dash.month.netProfit).toBeNull();
      expect(dash.counts.stockValue).toBeNull();
      expect(dash.payable).toBeNull();

      const sales = (await (await manager.api.get("/api/reports/sales")).json()).data;
      expect(sales.summary.grossProfit).toBeUndefined();
      expect(sales.summary.costOfGoods).toBeUndefined();

      const top = (await (await manager.api.get("/api/reports/top-products?sort=profit")).json()).data;
      for (const row of top.topProducts || []) {
        expect(row.profit).toBeUndefined();
      }

      const cats = (await (await manager.api.get("/api/reports/categories")).json()).data;
      for (const row of cats.categories || []) {
        expect(row.profit).toBeUndefined();
      }

      const stock = (await (await manager.api.get("/api/reports/stock")).json()).data;
      for (const row of stock || []) {
        expect(row.costPrice).toBeUndefined();
        expect(row.stockValue).toBeUndefined();
      }

      const expiry = (await (await manager.api.get("/api/reports/expiry")).json()).data;
      expect(expiry.valueAtRisk).toBeUndefined();
    } finally {
      await manager.api.dispose();
    }
  });

  test("owner cannot access /api/admin/* or tamper with super-admin account", async () => {
    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    try {
      expect((await owner.api.get("/api/admin/stats")).status()).toBe(403);
      expect((await owner.api.get("/api/admin/shops")).status()).toBe(403);
      expect((await owner.api.put("/api/admin/settings", { headers: owner.headers(), data: { allowSignup: true } })).status()).toBe(403);

      const staffJson = await (await owner.api.get("/api/staff")).json();
      const superAdminUser = staffJson.data.staff.find((u) => u.email === "admin@supermarket.com");
      expect(superAdminUser).toBeTruthy();

      const editRes = await owner.api.put(`/api/staff/${superAdminUser.id}`, {
        headers: owner.headers(),
        data: { role: "cashier", password: "NewPassword123!" },
      });
      expect(editRes.status()).toBe(403);

      const delRes = await owner.api.delete(`/api/staff/${superAdminUser.id}`, {
        headers: owner.headers(),
      });
      expect(delRes.status()).toBe(400);
    } finally {
      await owner.api.dispose();
    }
  });

  test("live 2-tenant MySQL isolation, subscription expiry (402), and shop deactivation (403) lockout", async () => {
    const admin = await createSignedInApi(playwrightRequest, "admin@supermarket.com", "admin123", BASE_API);
    const owner1 = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    let shop2Id = null;
    let shop2Db = null;
    const shop2Name = `Tenant Two ${Date.now()}`;
    const owner2Email = `owner2-${Date.now()}@tenanttwo.test`;

    try {
      const createShop = await admin.api.post("/api/admin/shops", {
        headers: admin.headers(),
        data: {
          shopName: shop2Name,
          ownerEmail: owner2Email,
          username: "OwnerTwo",
          password: "TenantTwoPass1!",
          phone: "9899887766",
          plan: "pro",
          days: 30,
        },
      });
      expect(createShop.status()).toBe(201);
      const createdData = (await createShop.json()).data;
      shop2Id = createdData.shopId;
      shop2Db = createdData.dbName;
      expect(shop2Db).toMatch(/^sm_test_shop_\d+$/);

      const owner2 = await createSignedInApi(playwrightRequest, owner2Email, "TenantTwoPass1!", BASE_API);
      try {
        const secretProd = await owner2.api.post("/api/products", {
          headers: owner2.headers(),
          data: {
            name: "TenantTwo Secret Item",
            barcode: "8909990001112",
            price: 199,
            mrp: 220,
            costPrice: 120,
            quantity: 10,
          },
        });
        expect(secretProd.status()).toBe(201);

        // Cross-tenant spoofing probes from Shop 1 must never read or mutate Shop 2 DB
        const queryProbe = await owner1.api.get(`/api/products?search=TenantTwo&shopId=${shop2Id}`, {
          headers: { "X-Tenant-ID": String(shop2Id), "X-Shop-Id": String(shop2Id) },
        });
        expect(queryProbe.status()).toBe(200);
        expect((await queryProbe.json()).data.products).toHaveLength(0);

        const bodyProbe = await owner1.api.post("/api/products", {
          headers: owner1.headers({ "X-Tenant-ID": String(shop2Id) }),
          data: {
            shopId: shop2Id,
            tenantId: shop2Id,
            name: "CrossTenantProbe",
            price: 55,
            quantity: 1,
          },
        });
        expect(bodyProbe.status()).toBe(201);
        const probeId = (await bodyProbe.json()).data.product.id;

        const shop2Prods = await queryDb(shop2Db, "SELECT name FROM products WHERE name = ?", ["CrossTenantProbe"]);
        expect(shop2Prods).toHaveLength(0);
        await owner1.api.delete(`/api/products/${probeId}`, { headers: owner1.headers() });

        // Subscription expiry triggers 402 SUBSCRIPTION_EXPIRED on writes while GET remains 200
        const expireRes = await admin.api.put(`/api/admin/shops/${shop2Id}`, {
          headers: admin.headers(),
          data: { subscriptionEnds: new Date(Date.now() - 2 * 86400000).toISOString() },
        });
        expect(expireRes.status()).toBe(200);

        expect((await owner2.api.get("/api/products")).status()).toBe(200);
        const expiredWrite = await owner2.api.post("/api/customers", {
          headers: owner2.headers(),
          data: { name: "BlockedWrite", phone: "9811002233" },
        });
        expect(expiredWrite.status()).toBe(402);
        expect((await expiredWrite.json()).code).toBe("SUBSCRIPTION_EXPIRED");

        // Shop deactivation revokes active tokens and blocks fresh logins with 403
        const toggleRes = await admin.api.patch(`/api/admin/shops/${shop2Id}/toggle`, {
          headers: admin.headers(),
        });
        expect(toggleRes.status()).toBe(200);

        const owner2AfterToggle = await owner2.api.get("/api/auth/me");
        expect([401, 403]).toContain(owner2AfterToggle.status());

        const anonCheck = await playwrightRequest.newContext({ baseURL: BASE_API });
        try {
          const freshBlocked = await anonCheck.post("/api/auth/login", {
            data: { email: owner2Email, password: "TenantTwoPass1!" },
          });
          expect(freshBlocked.status()).toBe(403);
          expect((await freshBlocked.json()).message).toMatch(/inactive/i);
        } finally {
          await anonCheck.dispose();
        }
      } finally {
        await owner2.api.dispose();
      }
    } finally {
      if (shop2Id) {
        await admin.api
          .delete(`/api/admin/shops/${shop2Id}`, {
            headers: admin.headers(),
            data: { confirm: shop2Name },
          })
          .catch(() => {});
      }
      if (shop2Db) {
        const dbs = await queryMasterDb("SHOW DATABASES LIKE ?", [shop2Db]);
        expect(dbs).toHaveLength(0);
      }
      await owner1.api.dispose();
      await admin.api.dispose();
    }
  });
});
