const fs = require("fs");
const { test, expect, request: playwrightRequest } = require("@playwright/test");
const { realSignIn, createSignedInApi, queryTenantDb } = require("./helpers/realHelpers");

const BASE_API = "http://127.0.0.1:5000";

test.describe("07. Security: XSS, Input Validation & Business Invariants (Real Backend)", () => {
  test("malicious barcode, SVG logo, and quote-breaking image URLs are rejected with HTTP 400", async ({ page }) => {
    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    try {
      const badBarcode = await owner.api.post("/api/products", {
        headers: owner.headers(),
        data: { name: "Bad Barcode Item", barcode: '8901<script>alert(1)</script>', price: 50, quantity: 1 },
      });
      expect(badBarcode.status()).toBe(400);
      expect((await badBarcode.json()).message).toMatch(/Barcode contains invalid characters/i);

      const badScan = await owner.api.post("/api/products/scan", {
        headers: owner.headers(),
        data: { barcode: "javascript:alert(1)", name: "Bad Scan", price: 50, quantity: 1 },
      });
      expect(badScan.status()).toBe(400);
      expect((await badScan.json()).message).toMatch(/Barcode contains invalid characters/i);

      const svgLogo = await owner.api.put("/api/settings", {
        headers: owner.headers(),
        data: {
          businessName: "FreshMart Superstore",
          logo: "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+",
        },
      });
      expect(svgLogo.status()).toBe(400);
      expect((await svgLogo.json()).message).toMatch(/PNG, JPG or WEBP/i);

      const quoteBreakLogo = await owner.api.put("/api/settings", {
        headers: owner.headers(),
        data: {
          businessName: "FreshMart Superstore",
          logo: 'data:image/png;base64,iVBORw0="onerror="alert(1)',
        },
      });
      expect(quoteBreakLogo.status()).toBe(400);
    } finally {
      await owner.api.dispose();
    }

    // Browser Settings UI must also reject .svg upload before hitting API
    await realSignIn(page, "owner@freshmart.com", "admin123");
    await page.goto("/settings");
    const logoInput = page.locator('input[type="file"][accept*="image/png"]');
    await logoInput.setInputFiles({
      name: "evil.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
    });
    await expect(page.getByText("Use a PNG, JPG or WEBP image")).toBeVisible();
  });

  test("stored XSS payloads, print frames, and CSV formula cells neutralize safely end-to-end", async ({ page }) => {
    const dialogs = [];
    page.on("dialog", (d) => {
      dialogs.push(`${d.type()}:${d.message()}`);
      d.dismiss().catch(() => {});
    });
    await page.addInitScript(() => {
      window.__xssTriggered = 0;
    });

    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    let createdProdId = null;
    const xssProdName = '=CMD|"<img src=x onerror="window.__xssTriggered=1">RealXssProduct';
    const xssBarcode = `89098${String(Date.now()).slice(-8)}`;

    try {
      const prodRes = await owner.api.post("/api/products", {
        headers: owner.headers(),
        data: {
          name: xssProdName,
          barcode: xssBarcode,
          category: "=2+2",
          price: 100,
          mrp: 120,
          costPrice: 70,
          quantity: 5,
        },
      });
      expect(prodRes.status()).toBe(201);
      createdProdId = (await prodRes.json()).data.product.id;

      await realSignIn(page, "owner@freshmart.com", "admin123");

      await page.goto("/stock");
      await expect(page.getByText("RealXssProduct").first()).toBeVisible();
      expect(await page.evaluate(() => window.__xssTriggered)).toBe(0);

      await page.goto("/billing");
      expect(await page.evaluate(() => window.__xssTriggered)).toBe(0);

      // Barcode Label print iframe must escape product name HTML
      await page.goto("/barcode");
      await page.getByPlaceholder("e.g. Tata Salt 1kg").fill('Tag <img src=x onerror="window.__xssTriggered=1">');
      await page.getByPlaceholder("100").fill("75");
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

      // Reports CSV export must neutralize formula injection payloads
      await page.goto("/reports");
      await page.getByRole("tab", { name: /Stock movement/i }).click();
      await expect(page.getByText("RealXssProduct").first()).toBeVisible();

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Export reports as CSV" }).click(),
      ]);
      const csvText = fs.readFileSync(await download.path(), "utf8");
      expect(csvText).toContain("'=CMD|");
      expect(csvText).not.toMatch(/(?:^|,|")\s*=CMD\|/m);
      expect(dialogs).toEqual([]);
    } finally {
      if (createdProdId) {
        await owner.api.delete(`/api/products/${createdProdId}`, { headers: owner.headers() }).catch(() => {});
        await queryTenantDb("DELETE FROM stock_movements WHERE product_id = ?", [createdProdId]).catch(() => {});
        await queryTenantDb("DELETE FROM products WHERE id = ?", [createdProdId]).catch(() => {});
      }
      await owner.api.dispose();
    }
  });

  test("negative validation & business invariants enforce bounds across products, customers, billing, and returns", async () => {
    const owner = await createSignedInApi(playwrightRequest, "owner@freshmart.com", "admin123", BASE_API);
    let tempProdId = null;
    let tempCustId = null;
    let tempBillId = null;

    try {
      // Product validation: price > mrp & negative opening stock
      const overMrp = await owner.api.post("/api/products", {
        headers: owner.headers(),
        data: { name: "OverMRP", price: 250, mrp: 200, quantity: 5 },
      });
      expect(overMrp.status()).toBe(400);

      const negQty = await owner.api.post("/api/products", {
        headers: owner.headers(),
        data: { name: "NegQty", price: 50, mrp: 60, quantity: -5 },
      });
      expect(negQty.status()).toBe(400);

      // Oversized staff password (>128 chars)
      const longStaffPw = await owner.api.post("/api/staff", {
        headers: owner.headers(),
        data: { username: "TooLong", email: `longpw-${Date.now()}@freshmart.com`, password: "A".repeat(129), role: "cashier" },
      });
      expect(longStaffPw.status()).toBe(400);

      // Invalid customer phone & negative payment
      const badPhone = await owner.api.post("/api/customers", {
        headers: owner.headers(),
        data: { name: "BadPhone", phone: "abc" },
      });
      expect(badPhone.status()).toBe(400);

      const negPay = await owner.api.post("/api/customers/1/payments", {
        headers: owner.headers(),
        data: { amount: -25, method: "cash" },
      });
      expect(negPay.status()).toBe(400);

      // Create temporary product & customer for stock/credit/refund invariants
      const ts = String(Date.now()).slice(-7);
      const prodCreate = await owner.api.post("/api/products", {
        headers: owner.headers(),
        data: { name: `BizCheck ${ts}`, barcode: `89077${ts}`, price: 100, mrp: 120, costPrice: 60, quantity: 5 },
      });
      expect(prodCreate.status()).toBe(201);
      tempProdId = (await prodCreate.json()).data.product.id;

      const insufficientStock = await owner.api.patch(`/api/products/${tempProdId}/stock`, {
        headers: owner.headers(),
        data: { operation: "subtract", quantity: 10, reason: "test" },
      });
      expect(insufficientStock.status()).toBe(400);

      const custCreate = await owner.api.post("/api/customers", {
        headers: owner.headers(),
        data: { name: `CreditCheck ${ts}`, phone: `983${ts}`, creditLimit: 150 },
      });
      expect(custCreate.status()).toBe(201);
      tempCustId = (await custCreate.json()).data.customer.id;

      // Selling 10 exceeds stock of 5
      const overStockBill = await owner.api.post("/api/bills", {
        headers: owner.headers(),
        data: {
          clientRef: `over-stock-${ts}`,
          items: [{ productId: tempProdId, quantity: 10 }],
          payments: [{ method: "cash", amount: 1000 }],
        },
      });
      expect(overStockBill.status()).toBe(400);

      // Expected price mismatch rejected
      const stalePriceBill = await owner.api.post("/api/bills", {
        headers: owner.headers(),
        data: {
          clientRef: `stale-price-${ts}`,
          items: [{ productId: tempProdId, quantity: 1, expectedPrice: 1 }],
          payments: [{ method: "cash", amount: 1 }],
        },
      });
      expect(stalePriceBill.ok()).toBe(false);

      // Credit limit enforcement: 2 units = 200 due > 150 limit
      const overCredit = await owner.api.post("/api/bills", {
        headers: owner.headers(),
        data: {
          clientRef: `over-credit-${ts}`,
          customerId: tempCustId,
          items: [{ productId: tempProdId, quantity: 2 }],
          paymentMethod: "credit",
          payments: [{ method: "credit", amount: 200 }],
          acceptDue: true,
        },
      });
      expect(overCredit.status()).toBe(400);
      expect((await overCredit.json()).code).toBe("CREDIT_LIMIT");

      // Valid split bill: total 200, cash 50, due 150
      const splitBill = await owner.api.post("/api/bills", {
        headers: owner.headers(),
        data: {
          clientRef: `split-bill-${ts}`,
          customerId: tempCustId,
          items: [{ productId: tempProdId, quantity: 2 }],
          payments: [{ method: "cash", amount: 50 }, { method: "credit", amount: 150 }],
          acceptDue: true,
        },
      });
      expect(splitBill.status()).toBe(201);
      const billData = (await splitBill.json()).data.bill;
      tempBillId = billData.id;
      const itemId = billData.items[0].id;

      // Over-returning quantity (> 2) rejected
      const overQtyReturn = await owner.api.post(`/api/bills/${tempBillId}/return`, {
        headers: owner.headers(),
        data: { items: [{ billItemId: itemId, quantity: 3 }], refundMethod: "cash", clientRef: `ret-qty-${ts}` },
      });
      expect(overQtyReturn.status()).toBe(400);

      // Over-collected cash refund (200 > 50 paid) rejected
      const overPaidReturn = await owner.api.post(`/api/bills/${tempBillId}/return`, {
        headers: owner.headers(),
        data: { items: [{ billItemId: itemId, quantity: 2 }], refundMethod: "cash", clientRef: `ret-cash-${ts}` },
      });
      expect(overPaidReturn.status()).toBe(400);
    } finally {
      if (tempBillId) {
        await owner.api.post(`/api/bills/${tempBillId}/cancel`, { headers: owner.headers(), data: { reason: "test cleanup" } }).catch(() => {});
      }
      if (tempCustId) {
        await owner.api.delete(`/api/customers/${tempCustId}`, { headers: owner.headers() }).catch(() => {});
      }
      if (tempProdId) {
        await owner.api.delete(`/api/products/${tempProdId}`, { headers: owner.headers() }).catch(() => {});
      }
      await owner.api.dispose();
    }
  });
});
