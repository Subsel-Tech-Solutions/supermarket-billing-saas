const assert = require("assert");
const crypto = require("crypto");
const path = require("path");
const { Op } = require("sequelize");

if (process.env.RUN_REAL_TENANT_TESTS !== "true") {
  throw new Error("Set RUN_REAL_TENANT_TESTS=true to run the real MySQL tenant isolation test.");
}

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const dbHost = process.env.DB_HOST || "localhost";
const dbPort = Number(process.env.DB_PORT || 3306);
if (!["localhost", "127.0.0.1", "::1"].includes(dbHost) || process.env.NODE_ENV === "production") {
  throw new Error("Real tenant isolation tests are restricted to a local, non-production MySQL server.");
}

const mysql = require("mysql2/promise");
const runId = crypto.randomBytes(8).toString("hex");
const prefix = `sm_test_isolation_${runId}_`;
const databaseNames = [`${prefix}alpha`, `${prefix}beta`];
const createdDatabases = [];
const databaseConfig = {
  host: dbHost,
  port: dbPort,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};

process.env.E2E_MODE = "false";
const { sequelize: masterSequelize } = require("../config/database");
process.env.E2E_MODE = "true";
process.env.TENANT_DB_PREFIX = prefix;
process.env.TENANT_IDLE_MINUTES = "120";
const tenantManager = require("../tenant/tenantManager");
const { nextSequence } = require("../utils/settings");
const { createBill, returnBill } = require("../controllers/billingController");

const run = async () => {
  let connection;
  try {
    connection = await mysql.createConnection(databaseConfig);
    const [existing] = await connection.query(
      "SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME IN (?, ?)",
      databaseNames,
    );
    assert.deepStrictEqual(existing, [], "Generated test database names already exist; refusing to alter them.");
    await connection.end();
    connection = null;

    const alphaName = databaseNames[0];
    const betaName = databaseNames[1];
    createdDatabases.push(alphaName, betaName);

    let alpha = await tenantManager.getTenant({ id: 101, name: "Isolation Alpha", dbName: alphaName });
    let beta = await tenantManager.getTenant({ id: 202, name: "Isolation Beta", dbName: betaName });

    await alpha.sequelize.query("ALTER TABLE bills DROP INDEX uq_bills_number");
    await alpha.sequelize.query("ALTER TABLE purchases DROP INDEX uq_purchases_number");
    await alpha.sequelize.query("ALTER TABLE sale_returns DROP INDEX uq_returns_number");
    await tenantManager.closeTenant(alphaName);
    alpha = await tenantManager.getTenant({ id: 101, name: "Isolation Alpha", dbName: alphaName });

    assert.notStrictEqual(alpha.sequelize, beta.sequelize);
    assert.notStrictEqual(alpha.models.Product, beta.models.Product);

    await beta.sequelize.query("ALTER TABLE sale_returns MODIFY client_ref VARCHAR(64) NULL");
    await beta.sequelize.query(
      "INSERT INTO sale_returns (id, return_number, client_ref, bill_id, total_amount, refund_method, createdAt, updatedAt) VALUES (999999, :returnNumber, NULL, 999, 1, 'cash', NOW(), NOW())",
      { replacements: { returnNumber: `LEGACY-${runId}` } },
    );
    await tenantManager.closeTenant(betaName);
    beta = await tenantManager.getTenant({ id: 202, name: "Isolation Beta", dbName: betaName });
    const migratedReturn = await beta.models.SaleReturn.findByPk(999999);
    assert.match(migratedReturn.clientRef, /^legacy-return-\d+$/);
    const [clientRefColumn] = await beta.sequelize.query(
      "SELECT IS_NULLABLE AS isNullable FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sale_returns' AND COLUMN_NAME = 'client_ref'",
    );
    assert.strictEqual(clientRefColumn[0].isNullable, "NO");
    const [clientRefIndex] = await beta.sequelize.query(
      "SELECT NON_UNIQUE AS nonUnique, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS indexColumns FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sale_returns' AND INDEX_NAME = 'uq_returns_bill_client_ref' GROUP BY INDEX_NAME, NON_UNIQUE",
    );
    assert.strictEqual(Number(clientRefIndex[0].nonUnique), 0);
    assert.strictEqual(clientRefIndex[0].indexColumns, "bill_id,client_ref");
    const [returnNumberIndex] = await beta.sequelize.query(
      "SELECT NON_UNIQUE AS nonUnique, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS indexColumns FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sale_returns' AND INDEX_NAME = 'uq_returns_number' GROUP BY INDEX_NAME, NON_UNIQUE",
    );
    assert.strictEqual(Number(returnNumberIndex[0].nonUnique), 0);
    assert.strictEqual(returnNumberIndex[0].indexColumns, "return_number");
    for (const { table, index, column } of [
      { table: "bills", index: "uq_bills_number", column: "bill_number" },
      { table: "purchases", index: "uq_purchases_number", column: "purchase_number" },
    ]) {
      const [indexes] = await alpha.sequelize.query(
        "SELECT NON_UNIQUE AS nonUnique, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS indexColumns FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND INDEX_NAME = :name GROUP BY INDEX_NAME, NON_UNIQUE",
        { replacements: { table, name: index } },
      );
      assert.strictEqual(Number(indexes[0]?.nonUnique), 0, `${table} numbers must have a unique database index.`);
      assert.strictEqual(indexes[0]?.indexColumns, column);
    }

    const sequenceMaxima = {};
    const allocate = async (tenant, column) => {
      const transaction = await tenant.sequelize.transaction();
      try {
        const { next } = await nextSequence(tenant.models, column, transaction);
        await transaction.commit();
        return next;
      } catch (error) {
        if (!transaction.finished) await transaction.rollback();
        throw error;
      }
    };
    for (const column of ["billSeq", "purchaseSeq", "returnSeq"]) {
      const allocations = await Promise.all(Array.from({ length: 24 }, () => allocate(alpha, column)));
      assert.strictEqual(new Set(allocations).size, allocations.length, `${column} allocations must be unique under concurrency.`);
      sequenceMaxima[column] = Math.max(...allocations);
    }
    const rolledBackTransaction = await alpha.sequelize.transaction();
    const { next: rolledBackNumber } = await nextSequence(alpha.models, "billSeq", rolledBackTransaction);
    await rolledBackTransaction.rollback();
    const afterRollbackNumber = await allocate(alpha, "billSeq");
    assert.ok(afterRollbackNumber > rolledBackNumber);
    assert.ok(afterRollbackNumber > sequenceMaxima.billSeq);
    sequenceMaxima.billSeq = afterRollbackNumber;

    const betaFirstBillNumber = await allocate(beta, "billSeq");
    assert.strictEqual(betaFirstBillNumber, 1, "Tenant bill sequences must be isolated from other tenant databases.");

    const alphaProduct = await alpha.models.Product.create({
      id: 1,
      name: "Alpha-only product",
      price: 11,
      quantity: 7,
      unit: "pcs",
      isActive: true,
    });
    assert.strictEqual(await beta.models.Product.findByPk(alphaProduct.id), null, "Tenant Beta must not read Alpha's product.");

    await beta.models.Product.create({
      id: alphaProduct.id,
      name: "Beta-only product",
      price: 22,
      quantity: 3,
      unit: "pcs",
      isActive: true,
    });
    const [alphaSettings, betaSettings] = await Promise.all([
      alpha.models.Setting.findByPk(1),
      beta.models.Setting.findByPk(1),
    ]);
    alphaSettings.data = { businessName: "Isolation Alpha" };
    betaSettings.data = { businessName: "Isolation Beta" };
    await Promise.all([alphaSettings.save(), betaSettings.save()]);

    const [alphaProductUpdated, betaProduct] = await Promise.all([
      alpha.models.Product.findByPk(alphaProduct.id),
      beta.models.Product.findByPk(alphaProduct.id),
    ]);
    alphaProductUpdated.quantity = 6;
    await alphaProductUpdated.save();
    assert.strictEqual((await beta.models.Product.findByPk(alphaProduct.id)).quantity, 3);
    assert.strictEqual(betaProduct.name, "Beta-only product");
    assert.strictEqual((await alpha.models.Setting.findByPk(1)).data.businessName, "Isolation Alpha");
    assert.strictEqual((await beta.models.Setting.findByPk(1)).data.businessName, "Isolation Beta");

    await tenantManager.closeTenant(alphaName);
    const reopenedAlpha = await tenantManager.getTenant({ id: 101, name: "Isolation Alpha", dbName: alphaName });
    assert.strictEqual((await reopenedAlpha.models.Product.findByPk(alphaProduct.id)).quantity, 6);
    assert.strictEqual((await reopenedAlpha.models.Setting.findByPk(1)).data.businessName, "Isolation Alpha");
    for (const column of ["billSeq", "purchaseSeq", "returnSeq"]) {
      const next = await allocate(reopenedAlpha, column);
      assert.ok(next > sequenceMaxima[column], `${column} must continue after reopening the tenant database.`);
      sequenceMaxima[column] = next;
    }

    await reopenedAlpha.models.Product.create({
      id: 2,
      name: "Concurrent checkout product",
      price: 10,
      quantity: 5,
      unit: "pcs",
      isActive: true,
    });
    const checkedProduct = await reopenedAlpha.models.Product.findByPk(2);
    checkedProduct.quantity = -1;
    await assert.rejects(() => checkedProduct.save());
    await checkedProduct.reload();
    assert.strictEqual(Number(checkedProduct.quantity), 5, "The database constraint must reject negative inventory.");

    const submitSale = async (clientRef) => {
      const response = {
        statusCode: 200,
        body: null,
        json(body) {
          this.body = body;
          return this;
        },
        status(statusCode) {
          this.statusCode = statusCode;
          return this;
        },
      };
      const request = {
        body: { clientRef, items: [{ productId: 2, quantity: 4 }], paymentMethod: "cash" },
        db: reopenedAlpha.models,
        isSuperAdmin: false,
        tenant: reopenedAlpha,
        user: { id: 1, role: "owner", username: "Concurrent Test" },
      };
      try {
        await createBill(request, response, (error) => {
          throw error;
        });
        return { response };
      } catch (error) {
        return { error, response };
      }
    };
    const checkoutResults = await Promise.all([
      submitSale(`stock-race-a-${runId}`),
      submitSale(`stock-race-b-${runId}`),
    ]);
    assert.strictEqual(checkoutResults.filter(({ response }) => response.statusCode === 201).length, 1);
    assert.strictEqual(checkoutResults.filter(({ error }) => error).length, 1);
    const failedCheckout = checkoutResults.find(({ error }) => error);
    assert.strictEqual(failedCheckout.error.statusCode, 400);
    assert.match(failedCheckout.error.message, /Insufficient stock/);
    assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(2)).quantity), 1);
    assert.strictEqual(await reopenedAlpha.models.Bill.count(), 1);
    const billItems = await reopenedAlpha.models.BillItem.findAll({ where: { productId: 2 } });
    assert.strictEqual(billItems.length, 1);
    const bill = await reopenedAlpha.models.Bill.findByPk(billItems[0].billId);
    assert.strictEqual(Number(bill.paidAmount), 40);
    assert.strictEqual(bill.payments.length, 1);
    assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 2, type: "sale" } }), 1);

    const checkoutItem = billItems[0];
    const submitReturn = async () => {
      const response = {
        statusCode: 200,
        body: null,
        json(body) {
          this.body = body;
          return this;
        },
        status(statusCode) {
          this.statusCode = statusCode;
          return this;
        },
      };
      const request = {
        body: {
          clientRef: `real-return-${runId}`,
          items: [{ billItemId: checkoutItem.id, quantity: 2 }],
          refundMethod: "cash",
        },
        db: reopenedAlpha.models,
        isSuperAdmin: false,
        params: { id: bill.id },
        tenant: reopenedAlpha,
        user: { id: 1, role: "owner", username: "Concurrent Test" },
      };
      try {
        await returnBill(request, response, (error) => {
          throw error;
        });
        return { response };
      } catch (error) {
        return { error, response };
      }
    };
    const returnResults = await Promise.all(Array.from({ length: 10 }, submitReturn));
    assert.strictEqual(returnResults.filter(({ response }) => response.statusCode === 201).length, 1);
    assert.strictEqual(returnResults.filter(({ response }) => response.body?.duplicate).length, 9);
    assert.strictEqual(await reopenedAlpha.models.SaleReturn.count({ where: { billId: bill.id } }), 1);
    assert.strictEqual(await reopenedAlpha.models.SaleReturnItem.count(), 1);
    const returnedBill = await reopenedAlpha.models.Bill.findByPk(bill.id);
    const returnedItem = await reopenedAlpha.models.BillItem.findByPk(checkoutItem.id);
    assert.strictEqual(Number(returnedBill.returnedAmount), 20);
    assert.strictEqual(returnedBill.status, "partially_returned");
    assert.strictEqual(Number(returnedItem.returnedQty), 2);
    assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(2)).quantity), 3);
    assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 2, type: "return" } }), 1);

    const excessiveReturnResponse = {
      statusCode: 200,
      body: null,
      json(body) {
        this.body = body;
        return this;
      },
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
    };
    let excessiveReturnError;
    await returnBill(
      {
        body: { clientRef: `real-return-excess-${runId}`, items: [{ billItemId: checkoutItem.id, quantity: 3 }] },
        db: reopenedAlpha.models,
        isSuperAdmin: false,
        params: { id: bill.id },
        tenant: reopenedAlpha,
        user: { id: 1, role: "owner", username: "Concurrent Test" },
      },
      excessiveReturnResponse,
      (error) => { excessiveReturnError = error; },
    );
    assert.strictEqual(excessiveReturnError?.statusCode, 400);
    assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(2)).quantity), 3);

    await reopenedAlpha.models.Product.create({
      id: 9,
      name: "Concurrent return product",
      price: 100,
      costPrice: 50,
      quantity: 0,
      unit: "pcs",
      isActive: true,
    });
    const returnCustomer = await reopenedAlpha.models.Customer.create({
      id: 2,
      name: "Concurrent return customer",
      phone: "9876543214",
      totalSpent: 100,
      balance: 0,
    });
    const returnRaceBill = await reopenedAlpha.models.Bill.create({
      id: 900,
      billNumber: `RACE-${runId}`,
      customerId: returnCustomer.id,
      customerName: returnCustomer.name,
      subtotal: 100,
      totalAmount: 100,
      paidAmount: 100,
      dueAmount: 0,
      returnedAmount: 0,
      paymentMethod: "cash",
      payments: [{ method: "cash", amount: 100 }],
      status: "completed",
    });
    const returnRaceItem = await reopenedAlpha.models.BillItem.create({
      id: 900,
      billId: returnRaceBill.id,
      productId: 9,
      productName: "Concurrent return product",
      quantity: 1,
      unitPrice: 100,
      costPrice: 50,
      totalPrice: 100,
    });
    const submitDistinctReturn = async (clientRef) => {
      const response = {
        statusCode: 200,
        body: null,
        json(body) { this.body = body; return this; },
        status(statusCode) { this.statusCode = statusCode; return this; },
      };
      const request = {
        body: { clientRef, refundMethod: "store_credit", items: [{ billItemId: returnRaceItem.id, quantity: 1 }] },
        db: reopenedAlpha.models,
        isSuperAdmin: false,
        params: { id: returnRaceBill.id },
        tenant: reopenedAlpha,
        user: { id: 1, role: "owner", username: "Concurrent Test" },
      };
      try {
        await returnBill(request, response, (error) => { throw error; });
        return { response };
      } catch (error) {
        return { error, response };
      }
    };
    const distinctReturnResults = await Promise.all(
      Array.from({ length: 8 }, (_, index) => submitDistinctReturn(`distinct-return-${index}-${runId}`)),
    );
    assert.strictEqual(distinctReturnResults.filter(({ response }) => response.statusCode === 201).length, 1);
    assert.strictEqual(distinctReturnResults.filter(({ error }) => error?.statusCode === 400).length, 7);
    assert.strictEqual(await reopenedAlpha.models.SaleReturn.count({ where: { billId: returnRaceBill.id } }), 1);
    const savedReturn = await reopenedAlpha.models.SaleReturn.findOne({ where: { billId: returnRaceBill.id } });
    assert.strictEqual(savedReturn.refundMethod, "store_credit");
    assert.strictEqual(Number(savedReturn.totalAmount), 100);
    assert.strictEqual(await reopenedAlpha.models.SaleReturnItem.count({ where: { returnId: savedReturn.id } }), 1);
    await assert.rejects(
      () => reopenedAlpha.models.SaleReturn.create({
        returnNumber: savedReturn.returnNumber,
        clientRef: `other-bill-same-return-number-${runId}`,
        billId: 999998,
        totalAmount: 1,
        refundMethod: "cash",
      }),
      (error) => error.name === "SequelizeUniqueConstraintError",
      "The database must reject duplicate return numbers even across different bills in one tenant.",
    );
    assert.strictEqual(Number((await reopenedAlpha.models.BillItem.findByPk(returnRaceItem.id)).returnedQty), 1);
    assert.strictEqual(Number((await reopenedAlpha.models.Bill.findByPk(returnRaceBill.id)).returnedAmount), 100);
    const creditedCustomer = await reopenedAlpha.models.Customer.findByPk(returnCustomer.id);
    assert.strictEqual(Number(creditedCustomer.totalSpent), 0);
    assert.strictEqual(Number(creditedCustomer.balance), -100);
    assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(9)).quantity), 1);
    assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 9, type: "return" } }), 1);

    await reopenedAlpha.models.Product.create({ id: 10, name: "Rollback return product", price: 50, quantity: 0, unit: "pcs", isActive: true });
    const rollbackCustomer = await reopenedAlpha.models.Customer.create({ id: 903, name: "Rollback return customer", phone: "9876543215", totalSpent: 50, balance: 0 });
    const rollbackBill = await reopenedAlpha.models.Bill.create({
      id: 901,
      billNumber: `ROLLBACK-${runId}`,
      customerId: rollbackCustomer.id,
      customerName: rollbackCustomer.name,
      subtotal: 50,
      totalAmount: 50,
      paidAmount: 50,
      paymentMethod: "cash",
      payments: [{ method: "cash", amount: 50 }],
      status: "completed",
    });
    const rollbackItem = await reopenedAlpha.models.BillItem.create({
      id: 901,
      billId: rollbackBill.id,
      productId: 10,
      productName: "Rollback return product",
      quantity: 1,
      unitPrice: 50,
      totalPrice: 50,
    });
    const originalAuditCreate = reopenedAlpha.models.AuditLog.create;
    reopenedAlpha.models.AuditLog.create = async (values, options) => {
      if (values.action === "BILL_RETURN") throw new Error("Simulated audit write failure");
      return originalAuditCreate.call(reopenedAlpha.models.AuditLog, values, options);
    };
    let returnRollbackError;
    try {
      await returnBill(
        {
          body: { clientRef: `rollback-return-${runId}`, refundMethod: "store_credit", items: [{ billItemId: rollbackItem.id, quantity: 1 }] },
          db: reopenedAlpha.models,
          isSuperAdmin: false,
          params: { id: rollbackBill.id },
          tenant: reopenedAlpha,
          user: { id: 1, role: "owner", username: "Concurrent Test" },
        },
        { status() { return this; }, json() { return this; } },
        (error) => { throw error; },
      );
    } catch (error) {
      returnRollbackError = error;
    } finally {
      reopenedAlpha.models.AuditLog.create = originalAuditCreate;
    }
    assert.match(returnRollbackError?.message || "", /Simulated audit write failure/);
    assert.strictEqual(await reopenedAlpha.models.SaleReturn.count({ where: { billId: rollbackBill.id } }), 0);
    assert.strictEqual(Number((await reopenedAlpha.models.BillItem.findByPk(rollbackItem.id)).returnedQty), 0);
    assert.strictEqual(Number((await reopenedAlpha.models.Bill.findByPk(rollbackBill.id)).returnedAmount), 0);
    assert.strictEqual((await reopenedAlpha.models.Bill.findByPk(rollbackBill.id)).status, "completed");
    assert.strictEqual(Number((await reopenedAlpha.models.Customer.findByPk(rollbackCustomer.id)).balance), 0);
    assert.strictEqual(Number((await reopenedAlpha.models.Customer.findByPk(rollbackCustomer.id)).totalSpent), 50);
    assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(10)).quantity), 0);
    assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 10, type: "return" } }), 0);

    await beta.models.Product.create({
      id: 3,
      name: "Beta-only product",
      price: 30,
      quantity: 3,
      unit: "pcs",
      isActive: true,
    });
    await reopenedAlpha.models.Customer.create({ id: 1, name: "Alpha Customer", phone: "9876543210" });
    await beta.models.Customer.create({ id: 1, name: "Beta Customer", phone: "9876543211" });
    await beta.models.Customer.create({ id: 3, name: "Beta-only customer", phone: "9876543212" });
    await beta.models.Bill.create({
      id: 1,
      billNumber: "BETA-000001",
      customerId: 1,
      customerName: "Beta Customer",
      subtotal: 22,
      totalAmount: 22,
      paidAmount: 22,
      paymentMethod: "cash",
      payments: [{ method: "cash", amount: 22 }],
    });
    await beta.models.BillItem.create({
      billId: 1,
      productId: 1,
      productName: "Beta-only product",
      quantity: 1,
      unitPrice: 22,
      costPrice: 10,
      totalPrice: 22,
    });
    await beta.models.Bill.create({
      id: 99,
      billNumber: "BETA-000002",
      customerId: 3,
      customerName: "Beta-only customer",
      subtotal: 30,
      totalAmount: 30,
      paidAmount: 30,
      paymentMethod: "cash",
      payments: [{ method: "cash", amount: 30 }],
    });
    await beta.models.BillItem.create({
      billId: 99,
      productId: 3,
      productName: "Beta-only product",
      quantity: 1,
      unitPrice: 30,
      costPrice: 15,
      totalPrice: 30,
    });
    await beta.models.Supplier.create({ id: 1, name: "Beta-only supplier", phone: "9876500001", balance: 12 });
    await beta.models.Purchase.create({
      id: 1,
      purchaseNumber: "BETA-PUR-000001",
      supplierId: 1,
      supplierName: "Beta-only supplier",
      purchaseDate: "2026-01-01",
      totalAmount: 12,
      paidAmount: 0,
      dueAmount: 12,
      paymentMethod: "cash",
    });
    await beta.models.PurchaseItem.create({
      purchaseId: 1,
      productId: 3,
      productName: "Beta-only product",
      quantity: 1,
      costPrice: 12,
      totalAmount: 12,
    });
    await beta.models.SaleReturn.create({
      id: 1,
      returnNumber: "BETA-RET-000001",
      clientRef: `beta-return-${runId}`,
      billId: 99,
      billNumber: "BETA-000002",
      customerId: 3,
      totalAmount: 5,
      refundMethod: "cash",
    });
    await beta.models.HeldBill.create({ id: 1, label: "Beta-only held bill", cart: [{ productId: 3, quantity: 1 }] });

    await reopenedAlpha.models.Product.bulkCreate([
      { id: 4, name: "Concurrent product edit", price: 10, quantity: 10, unit: "pcs", isActive: true },
      { id: 5, name: "Concurrent stock adjustment", price: 10, quantity: 5, unit: "pcs", isActive: true },
      { id: 6, name: "Duplicate checkout product", price: 10, quantity: 5, unit: "pcs", isActive: true },
      { id: 7, name: "Cashier race product", price: 10, quantity: 5, unit: "pcs", isActive: true },
      { id: 8, name: "Concurrent import product", price: 10, quantity: 5, unit: "pcs", isActive: true },
      { id: 11, name: "Concurrent bill number product A", price: 10, quantity: 1, unit: "pcs", isActive: true },
      { id: 12, name: "Concurrent bill number product B", price: 10, quantity: 1, unit: "pcs", isActive: true },
    ]);

    const express = require("express");
    const { User } = require("../models/master");
    const authPath = require.resolve("../middleware/auth");
    const previousAuthModule = require.cache[authPath];
    const originalFindByPk = User.findByPk;
    const originalFindOne = User.findOne;
    const originalFindAll = User.findAll;
    const originalGetTenant = tenantManager.getTenant;
    const originalJwtSecret = process.env.JWT_SECRET;
    const safeUser = (user) => ({ ...user, toSafeJSON() { return { id: this.id, username: this.username || `Owner ${this.id}` }; } });
    const users = new Map([
      [101, safeUser({ id: 101, shopId: 101, role: "owner", isActive: true, isSuperAdmin: false, tokenVersion: 0, shop: { id: 101, isActive: true, subscriptionEnds: null } })],
      [202, safeUser({ id: 202, shopId: 202, role: "owner", isActive: true, isSuperAdmin: false, tokenVersion: 0, shop: { id: 202, isActive: true, subscriptionEnds: null } })],
      [303, safeUser({ id: 303, shopId: 202, role: "cashier", isActive: true, isSuperAdmin: false, tokenVersion: 0, username: "Beta Cashier" })],
      [104, safeUser({ id: 104, shopId: 101, role: "cashier", isActive: true, isSuperAdmin: false, tokenVersion: 0, username: "Alpha Cashier One", shop: { id: 101, isActive: true, subscriptionEnds: null } })],
      [105, safeUser({ id: 105, shopId: 101, role: "cashier", isActive: true, isSuperAdmin: false, tokenVersion: 0, username: "Alpha Cashier Two", shop: { id: 101, isActive: true, subscriptionEnds: null } })],
    ]);
    let server;

    process.env.JWT_SECRET = "tenant-route-test-secret-at-least-32-characters";
    User.findByPk = async (id) => users.get(Number(id)) || null;
    User.findOne = async ({ where }) => {
      const user = users.get(Number(where.id));
      return user && Number(user.shopId) === Number(where.shopId) ? user : null;
    };
    User.findAll = async ({ where }) => [...users.values()].filter((user) => Number(user.shopId) === Number(where.shopId));
    tenantManager.getTenant = async (shop) => (shop.id === 101 ? reopenedAlpha : beta);
    delete require.cache[authPath];

    try {
      const { signAccessToken } = require("../middleware/auth");
      const app = express();
      app.use(express.json());
      app.use("/api/products", require("../routes/products"));
      app.use("/api/bills", require("../routes/bills"));
      app.use("/api/customers", require("../routes/customers"));
      app.use("/api/suppliers", require("../routes/suppliers"));
      app.use("/api/purchases", require("../routes/purchases"));
      app.use("/api/reports", require("../routes/reports"));
      app.use("/api/staff", require("../routes/staff"));
      app.use("/api/admin", require("../routes/admin"));
      app.use(require("../middleware/errorHandler").errorHandler);
      server = await new Promise((resolve, reject) => {
        const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
        listeningServer.once("error", reject);
      });

      const baseUrl = `http://127.0.0.1:${server.address().port}`;
      const tokenA = signAccessToken(users.get(101));
      const tokenB = signAccessToken(users.get(202));
      const cashierTokenOne = signAccessToken(users.get(104));
      const cashierTokenTwo = signAccessToken(users.get(105));
      const request = async (token, method, url, body, spoofedTenantId) => {
        const headers = {
          Authorization: `Bearer ${token}`,
          "X-Tenant-ID": String(spoofedTenantId),
        };
        const options = { method, headers };
        if (body !== undefined) {
          headers["Content-Type"] = "application/json";
          options.body = JSON.stringify(body);
        }
        const response = await fetch(`${baseUrl}${url}`, options);
        const contentType = response.headers.get("content-type") || "";
        const payload = contentType.includes("application/json") ? await response.json() : await response.arrayBuffer();
        return { status: response.status, contentType, contentDisposition: response.headers.get("content-disposition"), payload };
      };

      let response = await request(tokenA, "GET", "/api/products/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.product.name, "Alpha-only product");
      response = await request(tokenB, "GET", "/api/products/1?shopId=101", undefined, 101);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.product.name, "Beta-only product");
      response = await request(tokenA, "GET", "/api/products/3?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not read a product that exists only in Business B.");

      const productEditResults = await Promise.all([
        request(tokenA, "PUT", "/api/products/4", { name: "Concurrent product edit A", quantity: 8 }),
        request(tokenA, "PUT", "/api/products/4", { name: "Concurrent product edit B", quantity: 8 }),
      ]);
      assert.deepStrictEqual(productEditResults.map((result) => result.status), [200, 200]);
      assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(4)).quantity), 8);
      assert.strictEqual(
        await reopenedAlpha.models.StockMovement.count({ where: { productId: 4, type: "adjustment", quantity: { [Op.lt]: 0 } } }),
        1,
        "Concurrent absolute stock edits must create a movement only for the actual quantity change.",
      );

      const adjustmentResults = await Promise.all([
        request(tokenA, "PATCH", "/api/products/5/stock", { quantity: 4, operation: "subtract" }),
        request(tokenA, "PATCH", "/api/products/5/stock", { quantity: 4, operation: "subtract" }),
      ]);
      assert.deepStrictEqual(adjustmentResults.map((result) => result.status).sort(), [200, 400]);
      assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(5)).quantity), 1);
      assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 5, type: "adjustment" } }), 1);

      const importedProduct = {
        name: "Concurrent import product",
        price: 10,
        quantity: 3,
      };
      const importResults = await Promise.all([
        request(tokenA, "POST", "/api/products/bulk-import", { products: [importedProduct] }),
        request(tokenA, "POST", "/api/products/bulk-import", { products: [importedProduct] }),
      ]);
      assert.deepStrictEqual(importResults.map((result) => result.status), [200, 200]);
      assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(8)).quantity), 11);
      const importMovements = await reopenedAlpha.models.StockMovement.findAll({ where: { productId: 8, type: "import" }, order: [["id", "ASC"]] });
      assert.deepStrictEqual(importMovements.map((movement) => Number(movement.balanceAfter)), [8, 11]);

      const duplicateClientRef = `concurrent-duplicate-${runId}`;
      const duplicateResults = await Promise.all([
        request(tokenA, "POST", "/api/bills", { clientRef: duplicateClientRef, items: [{ productId: 6, quantity: 2 }], paymentMethod: "cash" }),
        request(tokenA, "POST", "/api/bills", { clientRef: duplicateClientRef, items: [{ productId: 6, quantity: 2 }], paymentMethod: "cash" }),
      ]);
      assert.deepStrictEqual(duplicateResults.map((result) => result.status).sort(), [200, 201]);
      assert.strictEqual(duplicateResults.filter((result) => result.payload.duplicate).length, 1);
      assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(6)).quantity), 3);
      assert.strictEqual(await reopenedAlpha.models.Bill.count({ where: { clientRef: duplicateClientRef } }), 1);
      assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 6, type: "sale" } }), 1);

      const cashierRaceRefs = [`cashier-race-a-${runId}`, `cashier-race-b-${runId}`];
      const cashierRaceResults = await Promise.all([
        request(cashierTokenOne, "POST", "/api/bills", { clientRef: cashierRaceRefs[0], items: [{ productId: 7, quantity: 4 }], paymentMethod: "cash" }),
        request(cashierTokenTwo, "POST", "/api/bills", { clientRef: cashierRaceRefs[1], items: [{ productId: 7, quantity: 4 }], paymentMethod: "cash" }),
      ]);
      assert.deepStrictEqual(cashierRaceResults.map((result) => result.status).sort(), [201, 400]);
      assert.strictEqual(Number((await reopenedAlpha.models.Product.findByPk(7)).quantity), 1);
      assert.strictEqual(await reopenedAlpha.models.Bill.count({ where: { clientRef: { [Op.in]: cashierRaceRefs } } }), 1);
      assert.strictEqual(await reopenedAlpha.models.StockMovement.count({ where: { productId: 7, type: "sale" } }), 1);

      const numberedBillRefs = [`numbered-bill-a-${runId}`, `numbered-bill-b-${runId}`];
      const numberedBillResults = await Promise.all([
        request(tokenA, "POST", "/api/bills", { clientRef: numberedBillRefs[0], items: [{ productId: 11, quantity: 1 }], paymentMethod: "cash" }),
        request(tokenA, "POST", "/api/bills", { clientRef: numberedBillRefs[1], items: [{ productId: 12, quantity: 1 }], paymentMethod: "cash" }),
      ]);
      assert.deepStrictEqual(numberedBillResults.map((result) => result.status), [201, 201]);
      const generatedBills = numberedBillResults.map((result) => result.payload.data.bill);
      assert.strictEqual(new Set(generatedBills.map((generatedBill) => generatedBill.billNumber)).size, 2);
      const invoiceResponse = await request(tokenA, "GET", `/api/bills/${generatedBills[0].id}/invoice`);
      assert.strictEqual(invoiceResponse.status, 200);
      assert.ok(invoiceResponse.contentDisposition.includes(`invoice-${generatedBills[0].billNumber}.pdf`));

      const numberedReturnResults = await Promise.all(generatedBills.map((generatedBill, index) =>
        request(tokenA, "POST", `/api/bills/${generatedBill.id}/return`, {
          clientRef: `numbered-return-${index}-${runId}`,
          items: [{ billItemId: generatedBill.items[0].id, quantity: 1 }],
          refundMethod: "cash",
        }),
      ));
      assert.deepStrictEqual(numberedReturnResults.map((result) => result.status), [201, 201]);
      assert.strictEqual(new Set(numberedReturnResults.map((result) => result.payload.data.returnNumber)).size, 2);

      response = await request(tokenA, "GET", "/api/customers/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.customer.name, "Alpha Customer");
      response = await request(tokenA, "GET", "/api/customers/3?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not read a customer that exists only in Business B.");
      response = await request(tokenA, "POST", "/api/customers/3/payments?shopId=202", { amount: 1 }, 202);
      assert.strictEqual(response.status, 404, "Business A must not apply a payment to another tenant's customer.");

      response = await request(tokenA, "GET", "/api/bills/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.bill.items[0].productName, "Concurrent checkout product");
      response = await request(tokenB, "GET", "/api/bills/99?shopId=101", undefined, 101);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.bill.billNumber, "BETA-000002");
      response = await request(tokenA, "GET", "/api/bills/99?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not read a bill that exists only in Business B.");
      response = await request(tokenA, "POST", "/api/bills/99/return?shopId=202", { clientRef: `foreign-return-${runId}`, items: [{ billItemId: 2, quantity: 1 }] }, 202);
      assert.strictEqual(response.status, 404, "Business A must not process a return against another tenant's bill.");
      assert.strictEqual(await beta.models.SaleReturn.count({ where: { billId: 99 } }), 1);
      response = await request(tokenA, "GET", "/api/bills/99/invoice?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Invoice downloads must use the authenticated tenant database.");
      response = await request(tokenA, "GET", "/api/bills/returns?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.returns.some((row) => row.returnNumber === "BETA-RET-000001"), false);
      response = await request(tokenA, "GET", "/api/bills/held?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.held.some((row) => row.label === "Beta-only held bill"), false);
      response = await request(tokenA, "DELETE", "/api/bills/held/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.ok(await beta.models.HeldBill.findByPk(1), "A held-bill ID from another tenant must not be deleted.");

      response = await request(tokenA, "GET", "/api/suppliers/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not read a supplier that exists only in Business B.");
      response = await request(tokenA, "POST", "/api/suppliers/1/payments?shopId=202", { amount: 1 }, 202);
      assert.strictEqual(response.status, 404, "Business A must not apply a payment to another tenant's supplier.");
      response = await request(tokenA, "GET", "/api/purchases/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not read a purchase that exists only in Business B.");
      response = await request(tokenA, "PATCH", "/api/purchases/1/cancel?shopId=202", { shopId: 202 }, 202);
      assert.strictEqual(response.status, 404, "Business A must not cancel a purchase that exists only in Business B.");
      assert.strictEqual((await beta.models.Purchase.findByPk(1)).status, "completed");

      for (const reportPath of [
        "dashboard",
        "day-end",
        "sales",
        "top-products",
        "categories",
        "gst",
        "profit",
        "staff",
        "stock",
        "expiry",
        "audit-logs",
      ]) {
        response = await request(
          tokenA,
          "GET",
          `/api/reports/${reportPath}?startDate=2026-01-01&endDate=2026-12-31&date=2026-11-30&shopId=202`,
          undefined,
          202,
        );
        assert.strictEqual(response.status, 200, `The ${reportPath} report should be available to the authenticated tenant.`);
        assert.strictEqual(JSON.stringify(response.payload).includes("BETA-000002"), false, `${reportPath} must not include another tenant's bill identifiers.`);
        assert.strictEqual(JSON.stringify(response.payload).includes("Beta-only product"), false, `${reportPath} must not include another tenant's products.`);
      }

      response = await request(tokenA, "GET", "/api/staff?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.payload.data.staff.some((user) => user.id === 303), false);
      response = await request(tokenA, "PUT", "/api/staff/303?shopId=202", { username: "Taken over" }, 202);
      assert.strictEqual(response.status, 404, "Business A must not edit another tenant's staff account.");
      response = await request(tokenA, "DELETE", "/api/staff/303?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 404, "Business A must not delete another tenant's staff account.");
      assert.strictEqual(users.get(303).username, "Beta Cashier");

      response = await request(
        tokenA,
        "POST",
        "/api/customers?shopId=202",
        { shopId: 202, name: "A-created customer", phone: "9876543213" },
        202,
      );
      assert.strictEqual(response.status, 201);
      assert.strictEqual(response.payload.data.customer.name, "A-created customer");
      assert.strictEqual(await beta.models.Customer.findOne({ where: { phone: "9876543213" } }), null);

      response = await request(
        tokenA,
        "PUT",
        "/api/products/1?shopId=202",
        { shopId: 202, name: "Alpha renamed product" },
        202,
      );
      assert.strictEqual(response.status, 200);
      assert.strictEqual((await reopenedAlpha.models.Product.findByPk(1)).name, "Alpha renamed product");
      assert.strictEqual((await beta.models.Product.findByPk(1)).name, "Beta-only product");
      response = await request(tokenA, "DELETE", "/api/products/1?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 200);
      assert.strictEqual((await reopenedAlpha.models.Product.findByPk(1)).isActive, false);
      assert.strictEqual((await beta.models.Product.findByPk(1)).isActive, true);

      response = await request(tokenA, "GET", "/api/admin/shops?shopId=202", undefined, 202);
      assert.strictEqual(response.status, 403, "Business accounts must not access platform-wide tenant administration.");
    } finally {
      if (server) {
        const serverClosed = new Promise((resolve) => server.close(resolve));
        if (server.closeAllConnections) server.closeAllConnections();
        await serverClosed;
      }
      User.findByPk = originalFindByPk;
      User.findOne = originalFindOne;
      User.findAll = originalFindAll;
      tenantManager.getTenant = originalGetTenant;
      if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = originalJwtSecret;
      delete require.cache[authPath];
      if (previousAuthModule) require.cache[authPath] = previousAuthModule;
      ["products", "bills", "customers", "suppliers", "purchases", "reports", "staff", "admin"].forEach((route) => {
        delete require.cache[require.resolve(`../routes/${route}`)];
      });
    }

    console.log("Real MySQL tests passed: tenant isolation, durable concurrent numbering, returns, checkout and inventory races.");
  } finally {
    if (connection) await connection.end();
    await tenantManager.closeAll();
    if (createdDatabases.length) {
      const cleanup = await mysql.createConnection(databaseConfig);
      try {
        for (const databaseName of createdDatabases) {
          if (!databaseName.startsWith(prefix)) throw new Error(`Refusing to drop unexpected database ${databaseName}`);
          await cleanup.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
        }
      } finally {
        await cleanup.end();
      }
    }
    await masterSequelize.close();
  }
};

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
