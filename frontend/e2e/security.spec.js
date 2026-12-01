const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { createMockState, installMockApi, signIn, localDate } = require("./helpers/mockBackend");

test.describe("Security boundaries, RBAC, XSS escaping & CSV protection", () => {
  test("unauthenticated redirects and localStorage tampering cannot escalate privileges", async ({ page }) => {
    const state = createMockState();
    await installMockApi(page, state);

    for (const route of ["/dashboard", "/billing", "/stock", "/reports", "/staff", "/settings", "/admin"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/, { timeout: 15000 });
    }

    // Forged client storage cannot bypass server /auth/me verification when unauthenticated
    await page.evaluate(() => {
      localStorage.setItem("user", JSON.stringify({ id: 1, role: "owner", isSuperAdmin: true, email: "forged@test.com" }));
      localStorage.setItem("token", "forged-jwt-token");
    });
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });
    await page.goto("/staff");
    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });

    // Even after signing in as cashier, forged localStorage claims cannot unlock owner/admin UI or APIs
    await signIn(page, "cashier@freshmart.com", "cashier-password");
    await expect(page).toHaveURL(/\/billing$/);

    await page.evaluate(() => {
      localStorage.setItem("user", JSON.stringify({ id: 4, role: "owner", isSuperAdmin: true, shopId: 1 }));
    });
    await page.goto("/staff");
    await expect(page).toHaveURL(/\/billing$/);

    const apiChecks = await page.evaluate(async () => {
      const results = {};
      for (const [key, url, opts] of [
        ["staffGet", "/api/staff", { method: "GET" }],
        ["settingsPut", "/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessName: "Hack" }) }],
        ["profitReport", "/api/reports/profit", { method: "GET" }],
        ["adminStats", "/api/admin/stats", { method: "GET" }],
      ]) {
        const res = await fetch(url, opts);
        results[key] = res.status;
      }
      return results;
    });
    expect(apiChecks).toEqual({
      staffGet: 403,
      settingsPut: 403,
      profitReport: 403,
      adminStats: 403,
    });
  });

  test("complete RBAC route & API boundaries for cashier, manager, and superadmin", async ({ page }) => {
    // 1. Cashier boundaries
    const state = createMockState();
    await installMockApi(page, state);
    await signIn(page, "cashier@freshmart.com", "cashier-password");
    await expect(page).toHaveURL(/\/billing$/);

    for (const label of ["Dashboard", "Stock", "Reports", "Staff"]) {
      await expect(page.locator("nav").getByRole("link", { name: label })).toHaveCount(0);
    }

    for (const restrictedRoute of [
      "/dashboard",
      "/stock",
      "/barcode",
      "/purchases",
      "/suppliers",
      "/expenses",
      "/reports",
      "/day-end",
      "/staff",
      "/admin",
    ]) {
      await page.goto(restrictedRoute);
      await expect(page).toHaveURL(/\/billing$/);
    }

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("tab", { name: "Business" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "My Account" })).toBeVisible();

    const cashierApi = await page.evaluate(async () => {
      const req = (url, method = "GET", body) =>
        fetch(url, {
          method,
          ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
        }).then((r) => r.status);
      return {
        addProduct: await req("/api/products", "POST", { name: "Hack", price: 10 }),
        bulkImport: await req("/api/products/bulk-import", "POST", { products: [{ name: "Hack", price: 10 }] }),
        adjustStock: await req("/api/products/1/stock", "PATCH", { operation: "add", quantity: 5 }),
        editProduct: await req("/api/products/1", "PUT", { price: 1 }),
        deleteProduct: await req("/api/products/1", "DELETE"),
        deleteCustomer: await req("/api/customers/1", "DELETE"),
        createCustomerCredit: await req("/api/customers", "POST", { name: "X", phone: "9000011111", creditLimit: 5000 }),
        updateCustomerCredit: await req("/api/customers/1", "PUT", { creditLimit: 99999 }),
        reportsDashboard: await req("/api/reports/dashboard", "GET"),
        staff: await req("/api/staff", "GET"),
        settingsPut: await req("/api/settings", "PUT", { businessName: "Pwn" }),
        adminStats: await req("/api/admin/stats", "GET"),
      };
    });
    for (const [k, status] of Object.entries(cashierApi)) {
      expect(status, `cashier API check ${k}`).toBe(403);
    }

    // 2. Manager boundaries & profit hiding
    await installMockApi(page, createMockState());
    await signIn(page, "manager@freshmart.com", "manager-password");
    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(page.getByText("Today's gross profit")).toHaveCount(0);
    await expect(page.getByText("Month net profit")).toHaveCount(0);
    await expect(page.getByText("Supplier payable")).toHaveCount(0);

    await page.goto("/staff");
    await expect(page).toHaveURL(/\/billing$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/reports");
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole("tab", { name: "Profit & Loss" })).toHaveCount(0);
    await expect(page.getByText("Gross profit")).toHaveCount(0);

    await page.getByRole("tab", { name: /Products/i }).click();
    await expect(page.getByRole("columnheader", { name: "Profit" })).toHaveCount(0);

    await page.getByRole("tab", { name: /Categories/i }).click();
    await expect(page.getByRole("columnheader", { name: "Profit" })).toHaveCount(0);

    await page.getByRole("tab", { name: /Stock movement/i }).click();
    await expect(page.getByRole("columnheader", { name: "Stock value" })).toHaveCount(0);

    await page.getByRole("tab", { name: /Expiry/i }).click();
    await expect(page.getByText("Stock value at risk")).toHaveCount(0);

    const managerApi = await page.evaluate(async () => {
      const get = (url) => fetch(url).then(async (r) => ({ status: r.status, body: await r.json() }));
      return {
        dashboard: await get("/api/reports/dashboard"),
        sales: await get("/api/reports/sales"),
        topProducts: await get("/api/reports/top-products"),
        categories: await get("/api/reports/categories"),
        stock: await get("/api/reports/stock"),
        expiry: await get("/api/reports/expiry"),
        profit: await get("/api/reports/profit"),
      };
    });
    expect(managerApi.dashboard.status).toBe(200);
    expect(managerApi.dashboard.body.data.canSeeProfit).toBe(false);
    expect(managerApi.dashboard.body.data.today.profit).toBeNull();
    expect(managerApi.dashboard.body.data.month.profit).toBeNull();
    expect(managerApi.dashboard.body.data.month.netProfit).toBeNull();
    expect(managerApi.dashboard.body.data.counts.stockValue).toBeNull();
    expect(managerApi.dashboard.body.data.payable).toBeNull();

    expect(managerApi.sales.body.data.summary.grossProfit).toBeUndefined();
    expect(managerApi.sales.body.data.summary.costOfGoods).toBeUndefined();
    expect(managerApi.topProducts.body.data.topProducts[0]?.profit).toBeUndefined();
    expect(managerApi.categories.body.data.categories[0]?.profit).toBeUndefined();
    expect(managerApi.stock.body.data[0]?.costPrice).toBeUndefined();
    expect(managerApi.stock.body.data[0]?.stockValue).toBeUndefined();
    expect(managerApi.expiry.body.data.valueAtRisk).toBeUndefined();
    expect(managerApi.profit.status).toBe(403);

    // 3. Non-impersonating SuperAdmin cannot hit shop routes or shop APIs
    await installMockApi(page, createMockState());
    await signIn(page, "admin@supermarket.com", "admin-password");
    await expect(page).toHaveURL(/\/admin$/);

    for (const shopRoute of ["/dashboard", "/billing", "/stock", "/reports", "/staff", "/settings"]) {
      await page.goto(shopRoute);
      await expect(page).toHaveURL(/\/admin$/);
    }

    const adminShopApi = await page.evaluate(async () => ({
      products: (await fetch("/api/products")).status,
      dashboard: (await fetch("/api/reports/dashboard")).status,
    }));
    expect(adminShopApi).toEqual({ products: 403, dashboard: 403 });
  });

  test("stored XSS payloads render safely across UI, receipts, and barcode print frames", async ({ page }) => {
    const dialogs = [];
    page.on("dialog", (d) => {
      dialogs.push(`${d.type()}:${d.message()}`);
      d.dismiss().catch(() => {});
    });
    await page.addInitScript(() => {
      window.__xssTriggered = 0;
    });

    const state = createMockState();
    const xssProd = '<img src=x onerror="window.__xssTriggered=1">Basmati XSS';
    const xssCust = '<svg onload="window.__xssTriggered=1">Alice XSS</svg>';
    state.shopDbs[1].settings.businessName = 'FreshMart <img src=x onerror="window.__xssTriggered=1">';
    state.shopDbs[1].settings.receiptHeader = '<script>window.__xssTriggered=1</script>Welcome';
    state.shopDbs[1].settings.receiptFooter = '<svg onload="window.__xssTriggered=1">Thanks</svg>';
    state.shopDbs[1].products[0].name = xssProd;
    state.shopDbs[1].customers[0].name = xssCust;
    state.shopDbs[1].bills.unshift({
      id: 901,
      billNumber: "INV-900001",
      customerId: state.shopDbs[1].customers[0].id,
      customerName: xssCust,
      customerPhone: state.shopDbs[1].customers[0].phone,
      cashierName: 'Owner <img src=x onerror="window.__xssTriggered=1">',
      subtotal: 499,
      itemDiscount: 0,
      discountAmount: 0,
      discountPercent: 0,
      taxAmount: 24.95,
      roundOff: 0.05,
      totalAmount: 500,
      paidAmount: 500,
      dueAmount: 0,
      returnedAmount: 0,
      status: "completed",
      notes: '<script>window.__xssTriggered=1</script>',
      payments: [{ method: "cash", amount: 500 }],
      items: [
        {
          id: 9011,
          productId: state.shopDbs[1].products[0].id,
          productName: xssProd,
          quantity: 1,
          returnedQty: 0,
          unit: "bag",
          unitPrice: 499,
          costPrice: 400,
          taxRate: 5,
          taxableAmount: 475.24,
          taxAmount: 23.76,
          totalPrice: 499,
          hsnCode: "1006",
        },
      ],
      createdAt: `${localDate(0)}T10:00:00.000Z`,
    });

    await installMockApi(page, state);
    await signIn(page, "owner@freshmart.com", "owner-password");

    for (const path of ["/dashboard", "/stock", "/billing", "/customers"]) {
      await page.goto(path);
      expect(await page.evaluate(() => window.__xssTriggered)).toBe(0);
    }

    // Transactions & Thermal Receipt Print Iframe Escaping
    await page.goto("/transactions");
    await page.getByRole("cell", { name: "INV-900001" }).click();
    const dialog = page.getByRole("dialog", { name: "INV-900001" });
    await dialog.getByRole("button", { name: "Print receipt" }).click();

    await page.waitForSelector("#receipt-print-frame", { state: "attached" });
    const receiptHtml = await page.evaluate(() => {
      const frame = document.getElementById("receipt-print-frame");
      return frame?.contentDocument?.documentElement?.innerHTML || "";
    });
    expect(receiptHtml).toContain("&lt;img src=x onerror=");
    expect(receiptHtml).toContain("&lt;script&gt;window.__xssTriggered=1&lt;/script&gt;");
    expect(receiptHtml).not.toMatch(/<img\s+src=x\s+onerror=/i);
    expect(receiptHtml).not.toMatch(/<script>\s*window\.__xssTriggered/i);
    expect(await page.evaluate(() => window.__xssTriggered)).toBe(0);

    // Barcode Label Print Iframe Escaping
    await page.goto("/barcode");
    await page.getByPlaceholder("e.g. Tata Salt 1kg").fill('Sugar <img src=x onerror="window.__xssTriggered=1">');
    await page.getByPlaceholder("100").fill("85");
    await page.getByRole("button", { name: /Add Label/i }).click();
    await page.getByRole("button", { name: /Print Labels \(1\)/i }).click();

    await page.waitForSelector("#doc-print-frame", { state: "attached" });
    const labelHtml = await page.evaluate(() => {
      const frame = document.getElementById("doc-print-frame");
      return frame?.contentDocument?.documentElement?.innerHTML || "";
    });
    expect(labelHtml).toContain("&lt;img src=x onerror=");
    expect(labelHtml).not.toMatch(/<img\s+src=x\s+onerror=/i);
    expect(await page.evaluate(() => window.__xssTriggered)).toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("file upload validation and CSV formula injection neutralization", async ({ page }) => {
    const state = createMockState();
    const formulaName = "=CMD|' /C calc'!A0";
    state.shopDbs[1].products[0].name = formulaName;
    if (state.shopDbs[1].bills[0]?.items?.[0]) {
      state.shopDbs[1].bills[0].items[0].productName = formulaName;
    }

    await installMockApi(page, state);
    await signIn(page, "owner@freshmart.com", "owner-password");

    // 1. Settings rejects .svg logo upload
    await page.goto("/settings");
    const logoInput = page.locator('input[type="file"][accept*="image/png"]');
    await logoInput.setInputFiles({
      name: "evil.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
    });
    await expect(page.getByText("Use a PNG, JPG or WEBP image")).toBeVisible();
    await expect(page.locator('img[alt="Logo"]')).toHaveCount(0);

    // 2. Bulk import rejects invalid extensions and oversized files
    await page.goto("/stock");
    await page.getByRole("button", { name: "Import Sheet" }).click();
    const importDialog = page.getByRole("dialog", { name: "Bulk Import Products" });
    const limitText = await importDialog.getByText(/maximum/i).textContent();
    const mbMatch = limitText && limitText.match(/(\d+)\s*MB/i);
    const maxMb = mbMatch ? parseInt(mbMatch[1], 10) : 5;

    const csvInput = importDialog.locator('input[type="file"]');
    await csvInput.setInputFiles({
      name: "payload.html",
      mimeType: "text/html",
      buffer: Buffer.from("<script>alert(1)</script>"),
    });
    await expect(page.getByText("Only .csv, .xlsx, .xls files supported")).toBeVisible();

    await csvInput.setInputFiles({
      name: "huge.csv",
      mimeType: "text/csv",
      buffer: Buffer.alloc((maxMb + 1) * 1024 * 1024, "a"),
    });
    await expect(page.getByText(new RegExp(`exceeds the ${maxMb} MB limit`, "i"))).toBeVisible();

    // 3. Reports CSV download prefixes formula cells with leading apostrophe
    await page.goto("/reports");
    await page.getByRole("tab", { name: /Stock movement/i }).click();
    await expect(page.getByText(formulaName)).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export reports as CSV" }).click(),
    ]);
    const csvPath = await download.path();
    const csvText = fs.readFileSync(csvPath, "utf8");
    expect(csvText).toContain("'=CMD|");
    expect(csvText).not.toMatch(/(?:^|,|")\s*=CMD\|/m);
  });
});
