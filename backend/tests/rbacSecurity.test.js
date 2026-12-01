const assert = require("assert");
const express = require("express");

process.env.JWT_SECRET = "super_secret_test_key_at_least_32_chars_long_12345";
process.env.JWT_REFRESH_SECRET = "super_secret_refresh_test_key_at_least_32_chars_long_12345";
process.env.NODE_ENV = "test";

const authPath = require.resolve("../middleware/auth");
const authModule = require(authPath);
const originalAuthExports = require.cache[authPath].exports;
const routePaths = [
  "../routes/reports",
  "../routes/settings",
  "../routes/staff",
  "../routes/products",
  "../routes/bills",
  "../routes/admin",
];
const loadedRoutes = [];

require.cache[authPath].exports = {
  ...authModule,
  protect: (req, res, next) => {
    req.user = { id: 1, role: req.headers["x-test-role"] || "cashier", username: "test" };
    req.isSuperAdmin = false;
    req.shopId = 101;
    req.tenant = {
      sequelize: {
        query: async (sql) => {
          if (sql.includes("AS currentStock")) {
            return [{ id: 1, name: "Rice", barcode: "123", category: "Staples", unit: "pcs", price: 100, costPrice: 80, currentStock: 5, soldQty: 2, returnedQty: 0, inwardQty: 7, afterQty: 0, adjustQty: 0 }];
          }
          if (sql.includes("bi.product_id AS productId")) {
            return [{ productId: 1, productName: "Rice", totalSold: 2, totalRevenue: 200, profit: 40, orderCount: 1 }];
          }
          if (sql.includes("AS category")) {
            return [{ category: "Staples", qty: 2, revenue: 200, profit: 40 }];
          }
          if (sql.includes("AS cost")) {
            return [{ revenue: 200, tax: 10, cost: 150 }];
          }
          if (sql.includes("COALESCE(SUM((CASE WHEN bi.quantity > 0 THEN bi.tax_amount")) {
            return [{ tax: 10 }];
          }
          if (sql.includes("AS bills")) {
            return [{ bills: 1, revenue: 200, discount: 0, due: 0, returns: 0 }];
          }
          if (sql.includes("GROUP BY date")) return [];
          if (sql.includes("GROUP BY hour")) return [];
          if (sql.includes("AS qty")) return [{ qty: 2 }];
          return [];
        },
      },
    };
    req.db = {
      Setting: {
        findByPk: async () => ({
          data: {
            businessName: "Example Market",
            purchasePrefix: "PUR",
            expenseCategories: ["Rent"],
            trackExpiry: true,
            paymentMethods: ["cash", "upi"],
            cashierCanCancel: false,
            timezoneOffsetMinutes: 330,
          },
        }),
      },
      Bill: { findAll: async () => [] },
      CustomerPayment: { sum: async () => 0 },
      Product: {
        findAll: async () => [{ id: 1, name: "Yogurt", quantity: 5, costPrice: 40, expiryDate: "2026-12-02" }],
      },
    };
    next();
  },
  requireActiveSubscription: (req, res, next) => next(),
};

const loadRoute = (path) => {
  const resolved = require.resolve(path);
  delete require.cache[resolved];
  loadedRoutes.push(resolved);
  return require(resolved);
};

const app = express();
app.use(express.json());
app.use("/api/reports", loadRoute(routePaths[0]));
app.use("/api/settings", loadRoute(routePaths[1]));
app.use("/api/staff", loadRoute(routePaths[2]));
app.use("/api/products", loadRoute(routePaths[3]));
app.use("/api/bills", loadRoute(routePaths[4]));
app.use("/api/admin", loadRoute(routePaths[5]));
app.use((err, req, res, next) => {
  res.status(err.statusCode || 500).json({ success: false, message: err.message });
});

const request = async (server, path, role, method = "GET", body) => {
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      "x-test-role": role,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
};

const check = async (name, fn) => {
  await fn();
  console.log(`✓ ${name}`);
};

(async () => {
  let server;
  try {
    server = await new Promise((resolve) => {
      const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });

    await check("cashier cannot access dashboard or day-end financial reports", async () => {
      for (const path of ["/api/reports/dashboard", "/api/reports/day-end"]) {
        const result = await request(server, path, "cashier");
        assert.strictEqual(result.status, 403, `${path} should reject cashiers`);
      }
    });

    await check("manager cannot access owner-only profit reports or full settings", async () => {
      for (const path of ["/api/reports/profit", "/api/settings"]) {
        const result = await request(server, path, "manager");
        assert.strictEqual(result.status, 403, `${path} should reject managers`);
      }
    });

    await check("manager cannot create staff accounts or change platform settings", async () => {
      const staff = await request(server, "/api/staff", "manager", "POST", {
        username: "Escalation",
        email: "escalation@example.com",
        password: "password",
        role: "owner",
      });
      const platform = await request(server, "/api/admin/settings", "manager");
      assert.strictEqual(staff.status, 403);
      assert.strictEqual(platform.status, 403);
    });

    await check("cashier cannot delete products", async () => {
      const result = await request(server, "/api/products/9", "cashier", "DELETE");
      assert.strictEqual(result.status, 403);
    });

    await check("cashier cannot cancel invoices unless an owner has enabled that permission", async () => {
      const result = await request(server, "/api/bills/9/cancel", "cashier", "PATCH", { reason: "not allowed" });
      assert.strictEqual(result.status, 403);
    });

    await check("owner receives full settings while cashier POS settings exclude management-only fields", async () => {
      const ownerSettings = await request(server, "/api/settings", "owner");
      const cashierSettings = await request(server, "/api/settings/pos", "cashier");
      assert.strictEqual(ownerSettings.status, 200);
      assert.strictEqual(ownerSettings.body.data.settings.purchasePrefix, "PUR");
      assert.strictEqual(cashierSettings.status, 200);
      assert.strictEqual(cashierSettings.body.data.settings.businessName, "Example Market");
      assert.strictEqual(cashierSettings.body.data.settings.purchasePrefix, undefined);
      assert.strictEqual(cashierSettings.body.data.settings.expenseCategories, undefined);
      assert.strictEqual(cashierSettings.body.data.settings.trackExpiry, undefined);
    });

    await check("owner cannot change their own role through the staff controller", async () => {
      const { User } = require("../models/master");
      const { updateStaff } = require("../controllers/staffController");
      const originalFindOne = User.findOne;
      const owner = {
        id: 1,
        username: "owner",
        email: "owner@example.com",
        role: "owner",
        phone: null,
        isActive: true,
        isSuperAdmin: false,
      };
      User.findOne = async () => owner;
      let error;
      try {
        await updateStaff(
          { params: { id: "1" }, user: { id: 1 }, shopId: 101, body: { role: "manager" } },
          { json: () => assert.fail("self role change must not succeed") },
          (err) => { error = err; },
        );
      } finally {
        User.findOne = originalFindOne;
      }
      assert.strictEqual(error?.statusCode, 400);
    });

    await check("manager cannot see profit or cost metrics in sales, top-products, categories, stock, or expiry reports", async () => {
      const salesMgr = await request(server, "/api/reports/sales", "manager");
      assert.strictEqual(salesMgr.status, 200);
      assert.strictEqual(salesMgr.body.data.summary.grossProfit, undefined);
      assert.strictEqual(salesMgr.body.data.summary.costOfGoods, undefined);

      const salesOwner = await request(server, "/api/reports/sales", "owner");
      assert.strictEqual(salesOwner.status, 200);
      assert.strictEqual(salesOwner.body.data.summary.grossProfit, 40);
      assert.strictEqual(salesOwner.body.data.summary.costOfGoods, 150);

      const topMgr = await request(server, "/api/reports/top-products?sort=profit", "manager");
      assert.strictEqual(topMgr.status, 200);
      assert.strictEqual(topMgr.body.data.topProducts[0].profit, undefined);

      const topOwner = await request(server, "/api/reports/top-products?sort=profit", "owner");
      assert.strictEqual(topOwner.body.data.topProducts[0].profit, 40);

      const catMgr = await request(server, "/api/reports/categories", "manager");
      assert.strictEqual(catMgr.status, 200);
      assert.strictEqual(catMgr.body.data.categories[0].profit, undefined);

      const stockMgr = await request(server, "/api/reports/stock", "manager");
      assert.strictEqual(stockMgr.status, 200);
      assert.strictEqual(stockMgr.body.data[0].costPrice, undefined);
      assert.strictEqual(stockMgr.body.data[0].stockValue, undefined);

      const stockOwner = await request(server, "/api/reports/stock", "owner");
      assert.strictEqual(stockOwner.body.data[0].costPrice, 80);
      assert.strictEqual(stockOwner.body.data[0].stockValue, 400);

      const expiryMgr = await request(server, "/api/reports/expiry", "manager");
      assert.strictEqual(expiryMgr.status, 200);
      assert.strictEqual(expiryMgr.body.data.valueAtRisk, undefined);
    });

    await check("return-to-admin rejects revoked admin access and refresh sessions", async () => {
      const { User, RefreshToken } = require("../models/master");
      const { returnToAdmin } = require("../controllers/adminController");
      const originalFindByPk = User.findByPk;
      const originalRefreshFindOne = RefreshToken.findOne;
      const { signAccessToken, signRefreshToken } = authModule;
      const response = {
        cookie: () => response,
        clearCookie: () => response,
        json: () => response,
      };
      const invoke = async (accessVersion, currentVersion, refreshToken) => {
        User.findByPk = async () => ({
          id: 1,
          isActive: true,
          isSuperAdmin: true,
          tokenVersion: currentVersion,
        });
        RefreshToken.findOne = async () => null;
        let error;
        await returnToAdmin(
          {
            cookies: {
              adminAccessToken: signAccessToken({ id: 1, tokenVersion: accessVersion }),
              adminRefreshToken: refreshToken,
            },
          },
          response,
          (err) => { error = err; },
        );
        return error;
      };
      try {
        const staleRefresh = signRefreshToken({ id: 1, tokenVersion: 0 }, "admin-family");
        const staleAccess = await invoke(0, 1, staleRefresh);
        assert.strictEqual(staleAccess?.statusCode, 401);

        const refresh = signRefreshToken({ id: 1, tokenVersion: 0 }, "admin-family");
        const revokedRefresh = await invoke(0, 0, refresh);
        assert.strictEqual(revokedRefresh?.statusCode, 401);
      } finally {
        User.findByPk = originalFindByPk;
        RefreshToken.findOne = originalRefreshFindOne;
      }
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    loadedRoutes.forEach((path) => delete require.cache[path]);
    require.cache[authPath].exports = originalAuthExports;
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
