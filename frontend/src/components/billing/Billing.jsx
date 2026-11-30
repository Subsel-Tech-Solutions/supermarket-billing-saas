// src/components/billing/Billing.jsx — POS: scan / search → cart → checkout (split pay, credit, loyalty, hold)
import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import toast from "react-hot-toast";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  Receipt,
  Camera,
  CameraOff,
  CheckCircle,
  PauseCircle,
  PlayCircle,
  User,
  Printer,
  FileText,
  X,
  Gift,
  Percent,
  WifiOff,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import BarcodeScanner from "../shared/BarcodeScanner";
import { productAPI, billAPI, customerAPI, openInvoice, newClientRef } from "../../services/api";
import { formatCurrency, formatQty, getErrorMessage, debounce, num, PAYMENT_LABELS, currencySymbol, cleanPhone, isValidPhone, amountToWords } from "../../utils/helpers";
import { calculateBill } from "../../utils/billMath";
import { printReceipt } from "../../utils/receipt";
import { Spinner, Modal, ConfirmDialog, Breadcrumbs } from "../shared/UI";
import { useSettings } from "../../context/SettingsContext";
import { useAuth } from "../../context/AuthContext";
import usePersistentCart from "../../hooks/usePersistentCart";
import useOnline from "../../hooks/useOnline";
import CheckoutModal from "./CheckoutModal";

const mono = { fontFamily: "JetBrains Mono, monospace" };
const qtyBtn = {
  width: 32,
  height: 32,
  borderRadius: 8,
  background: "var(--bg-secondary)",
  border: "1px solid var(--border)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  color: "var(--text-primary)",
  flexShrink: 0,
};

function CartItem({ item, line, onQty, onDiscount, onRemove, canDiscount }) {
  const [editDisc, setEditDisc] = useState(false);
  const step = item.allowDecimal ? 0.25 : 1;
  return (
    <div
      className="fade-in rounded-xl p-3.5 shadow-sm mb-2.5"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
    >
      <div className="billing-cart-item-row" style={{ alignItems: "flex-start" }}>
        <div className="billing-cart-item-name">
          <p style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", lineHeight: 1.3 }}>{item.name}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, fontSize: 11.5, color: "var(--text-muted)", flexWrap: "wrap" }}>
            {item.mrp > item.price && <span style={{ textDecoration: "line-through", ...mono }}>{formatCurrency(item.mrp)}</span>}
            <span style={{ ...mono, color: "var(--accent-dark)", fontWeight: 600 }}>
              {formatCurrency(item.price)}
              {item.unit && item.unit !== "pcs" ? ` / ${item.unit}` : ""}
            </span>
            {item.hsnCode && <span>• HSN: {item.hsnCode}</span>}
            {item.taxRate > 0 && <span>• GST: {item.taxRate}%</span>}
            {num(item.discount) > 0 && <span style={{ color: "var(--success)", fontWeight: 600 }}>• −{formatCurrency(item.discount)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <p className="billing-cart-item-total tabular" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", ...mono }}>
            {formatCurrency(line?.total ?? 0)}
          </p>
          <button
            onClick={() => onRemove(item.productId)}
            aria-label="Remove"
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 4, display: "flex" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--danger)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-muted)")}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2.5 mt-2.5" style={{ borderTop: "1px solid var(--border)" }}>
        {canDiscount ? (
          <button
            type="button"
            onClick={() => setEditDisc(!editDisc)}
            aria-label="Item discount"
            title="Item discount"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer"
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid rgba(var(--accent-rgb), 0.32)",
              color: num(item.discount) > 0 ? "var(--success)" : "var(--accent-dark)",
            }}
          >
            <Percent size={12} />
            <span>Discount</span>
          </button>
        ) : (
          <span />
        )}

        <div className="billing-cart-item-qty flex items-center gap-1 p-0.5 rounded-lg" style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}>
          <button onClick={() => onQty(item.productId, Math.round((item.quantity - step) * 1000) / 1000)} style={qtyBtn} aria-label="Decrease">
            <Minus size={12} />
          </button>
          <input
            value={item.qtyText ?? String(item.quantity)}
            onChange={(e) => onQty(item.productId, e.target.value, true)}
            onBlur={() => onQty(item.productId, item.quantity)}
            inputMode="decimal"
            aria-label="Quantity"
            className="tabular"
            style={{
              width: item.allowDecimal ? 50 : 38,
              height: 32,
              textAlign: "center",
              fontSize: 13.5,
              fontWeight: 700,
              padding: "2px",
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "var(--text-primary)",
              ...mono,
            }}
          />
          <button onClick={() => onQty(item.productId, Math.round((item.quantity + step) * 1000) / 1000)} style={qtyBtn} aria-label="Increase">
            <Plus size={12} />
          </button>
        </div>
      </div>

      {editDisc && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 12, color: "var(--text-secondary)" }}>
          Item discount ({currencySymbol()})
          <input
            type="number"
            min="0"
            autoFocus
            value={item.discount || ""}
            onChange={(e) => onDiscount(item.productId, e.target.value)}
            className="input-field"
            style={{ width: 110, padding: "5px 8px" }}
          />
          <button className="btn-ghost" style={{ padding: "4px 10px" }} onClick={() => setEditDisc(false)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

const emptyCheckout = (method) => ({
  discountValue: "",
  discountType: "amount",
  redeemPoints: "",
  split: false,
  method,
  payments: {},
  tendered: "",
  notes: "",
  customerGst: "",
  // Must be ticked before a shortfall can be booked as udhaar.
  acceptDue: false,
});

export default function Billing() {
  const { settings } = useSettings();
  const { can } = useAuth();
  const canDiscount = can("owner", "manager") || settings.cashierCanDiscount;
  const methods = (settings.paymentMethods && settings.paymentMethods.length ? settings.paymentMethods : ["cash", "upi", "card"]).filter(
    (m) => m !== "credit" || settings.allowCreditSale,
  );

  // The cart lives in localStorage, so refreshes, crashes, token refreshes and accidental tab
  // closes do not mean re-scanning the whole trolley.
  const { cart, setCart, meta, setMeta, restored, clearCart, dismissRestored } = usePersistentCart();
  const { online, recheck, isChecking } = useOnline();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [customerOpen, setCustomerOpen] = useState(true);
  const [custPhone, setCustPhone] = useState(() => meta.custPhone || "");
  const [custName, setCustName] = useState(() => meta.custName || "");
  const [lookingUp, setLookingUp] = useState(false);
  const [held, setHeld] = useState([]);
  const [heldTotal, setHeldTotal] = useState(0);
  const [heldPage, setHeldPage] = useState(1);
  const [heldPages, setHeldPages] = useState(1);
  const [heldOpen, setHeldOpen] = useState(false);
  const [heldBillToResume, setHeldBillToResume] = useState(null);
  const [clearCartConfirm, setClearCartConfirm] = useState(false);
  const [heldId, setHeldId] = useState(() => meta.heldId || null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkout, setCheckout] = useState(emptyCheckout(settings.defaultPaymentMethod || "cash"));
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastBill, setLastBill] = useState(null);
  // Mobile: the cart is a sheet that slides up rather than a permanently docked panel.
  const [cartOpen, setCartOpen] = useState(false);
  // Kept after the success modal is dismissed so a jammed or out-of-paper printer can be
  // retried without digging through Sales History mid-queue.
  const [prevBill, setPrevBill] = useState(null);
  const searchRef = useRef(null);
  const usbBuffer = useRef("");
  const usbTimer = useRef(null);
  // One key per checkout attempt. Kept until the sale succeeds so a retry after a
  // timeout re-uses it and the server returns the first bill instead of making a second.
  const clientRef = useRef(newClientRef());

  // Keep the customer fields with the cart they belong to.
  useEffect(() => {
    setMeta({ custPhone, custName, heldId });
  }, [custPhone, custName, heldId, setMeta]);

  // Tell the cashier once that an interrupted sale was recovered.
  useEffect(() => {
    if (!restored) return;
    toast.success(`Recovered ${cart.length} item${cart.length === 1 ? "" : "s"} from your last sale`, { duration: 4000 });
    dismissRestored();
  }, [restored]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Cart operations ────────────────────────────────────────────────────────
  const addToCart = useCallback(
    (product, qty = 1) => {
      const stock = num(product.quantity);
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        const nextQty = (existing ? existing.quantity : 0) + qty;
        if (nextQty > stock) {
          toast.error(stock <= 0 ? `"${product.name}" is out of stock` : `Only ${formatQty(stock, product.unit)} in stock`);
          return prev;
        }
        if (existing) return prev.map((i) => (i.productId === product.id ? { ...i, quantity: nextQty, qtyText: undefined } : i));
        return [
          {
            productId: product.id,
            hsnCode: product.hsnCode || null,
            name: product.name,
            mrp: product.mrp ? num(product.mrp) : null,
            price: num(product.price),
            taxRate: num(product.taxRate),
            unit: product.unit,
            allowDecimal: !!product.allowDecimal,
            quantity: qty,
            discount: 0,
            stockQty: stock,
          },
          ...prev,
        ];
      });
      setSearchQuery("");
      setSearchResults([]);
      setActiveIdx(0);
    },
    [],
  );

  const handleScan = useCallback(
    async (barcode) => {
      const code = String(barcode).trim();
      if (!code) return;
      if (!online) {
        toast.error("Offline: cannot lookup barcode while disconnected.", { id: "scan-offline" });
        return;
      }
      try {
        const res = await productAPI.getByBarcode(code);
        addToCart(res.data.data.product);
        toast.success(res.data.data.product.name, { duration: 900, icon: "✓" });
      } catch (err) {
        if (err?.response?.status === 404) toast.error(`No product for barcode ${code}`);
        else toast.error(getErrorMessage(err));
      }
    },
    [addToCart],
  );

  const updateQty = (productId, value, typing = false) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId !== productId) return i;
          if (typing) {
            const cleaned = String(value).replace(i.allowDecimal ? /[^0-9.]/g : /[^0-9]/g, "");
            const n = parseFloat(cleaned);
            return { ...i, qtyText: cleaned, quantity: Number.isFinite(n) && n > 0 ? n : i.quantity };
          }
          let q = num(value);
          if (!i.allowDecimal) q = Math.round(q);
          if (q <= 0) return null;
          if (q > i.stockQty) {
            toast.error(`Only ${formatQty(i.stockQty, i.unit)} in stock`);
            q = i.stockQty;
          }
          return { ...i, quantity: q, qtyText: undefined };
        })
        .filter(Boolean),
    );
  };
  const setItemDiscount = (productId, value) => setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, discount: Math.max(0, num(value)) } : i)));
  const removeFromCart = (id) => setCart((prev) => prev.filter((i) => i.productId !== id));
  const resetSale = () => {
    clearCart();
    setCustomer(null);
    setCustPhone("");
    setCustName("");
    setHeldId(null);
    setCartOpen(false);
    setCheckout(emptyCheckout(settings.defaultPaymentMethod || "cash"));
    // A finished sale is a new transaction, so the next one gets a fresh idempotency key.
    clientRef.current = newClientRef();
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  // ── Search ─────────────────────────────────────────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const doSearch = useCallback(
    debounce(async (q) => {
      if (!q.trim()) {
        setSearchResults([]);
        return;
      }
      setSearching(true);
      try {
        const res = await productAPI.getAll({ search: q, limit: 8 });
        setSearchResults(res.data.data.products);
        setActiveIdx(0);
      } catch (err) {
        toast.error(getErrorMessage(err), { id: "product-search" });
      } finally {
        setSearching(false);
      }
    }, 250),
    [],
  );

  const onSearchKey = async (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, searchResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const q = searchQuery.trim();
      if (!q) return;
      if (searchResults[activeIdx] && !/^\d{6,}$/.test(q)) return addToCart(searchResults[activeIdx]);
      // Barcode typed / scanned into the box
      try {
        const res = await productAPI.getByBarcode(q);
        addToCart(res.data.data.product);
      } catch (err) {
        if (err?.response?.status === 404) toast.error(`No product found for "${q}"`);
        else toast.error(getErrorMessage(err));
      }
    } else if (e.key === "Escape") {
      setSearchQuery("");
      setSearchResults([]);
    }
  };

  // ── Customer lookup ────────────────────────────────────────────────────────
  const lookupCustomer = async (phone) => {
    const p = cleanPhone(phone);
    if (p.length < 6) return;
    setLookingUp(true);
    try {
      const r = await customerAPI.lookup(p);
      const c = r.data.data.customer;
      setCustomer(c);
      if (c) setCustName(c.name);
    } catch (err) {
      toast.error(getErrorMessage(err), { id: "customer-lookup" });
    } finally {
      setLookingUp(false);
    }
  };

  // ── Held bills ─────────────────────────────────────────────────────────────
  const loadHeld = useCallback(async (page = 1) => {
    try {
      const r = await billAPI.getHeld({ page });
      const data = r.data.data;
      setHeld(data.held);
      setHeldTotal(data.total);
      setHeldPage(data.page);
      setHeldPages(data.pages);
    } catch (err) {
      toast.error(getErrorMessage(err), { id: "held-bills-load" });
    }
  }, []);
  useEffect(() => {
    loadHeld(1);
  }, [loadHeld]);

  const holdCurrent = async () => {
    if (!online) return toast.error("Cannot hold bill while offline: connection to server is required.", { id: "hold-offline" });
    if (!cart.length) return toast.error("Cart is empty");
    try {
      await billAPI.hold({
        label: custName || custPhone || undefined,
        cart,
        meta: { custPhone, custName },
      });
      let cleanupError = null;
      if (heldId) {
        try {
          await billAPI.deleteHeld(heldId);
        } catch (err) {
          cleanupError = err;
        }
      }
      toast.success("Bill put on hold");
      if (cleanupError) {
        toast.error(`New bill was held, but the resumed bill could not be removed: ${getErrorMessage(cleanupError)}`, {
          id: "held-bill-cleanup",
          duration: 6000,
        });
      }
      resetSale();
      loadHeld(1);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const applyHeldBill = (h) => {
    setCart(h.cart || []);
    setCustPhone(h.meta?.custPhone || "");
    setCustName(h.meta?.custName || "");
    setCustomer(null);
    if (h.meta?.custPhone) lookupCustomer(h.meta.custPhone);
    setHeldId(h.id);
    setHeldOpen(false);
    // A resumed bill is a different transaction from whatever was in the cart before.
    clientRef.current = newClientRef();
  };
  const resumeHeld = (h) => {
    if (cart.length) {
      setHeldBillToResume(h);
      return;
    }
    applyHeldBill(h);
  };

  // ── Totals (same math as server) ──────────────────────────────────────────
  const netBeforeBillDiscount = cart.reduce((s, i) => s + Math.max(0, i.price * i.quantity - num(i.discount)), 0);
  const billDiscount =
    checkout.discountType === "percent" ? (netBeforeBillDiscount * Math.min(100, num(checkout.discountValue))) / 100 : num(checkout.discountValue);
  const redeem = Math.floor(num(checkout.redeemPoints));
  const calc = useMemo(
    () =>
      calculateBill(
        cart.map((i) => ({ productId: i.productId, price: i.price, quantity: i.quantity, discount: i.discount, taxRate: i.taxRate })),
        {
          billDiscount,
          loyaltyDiscount: redeem * num(settings.loyaltyPointValue, 1),
          pricesIncludeTax: settings.pricesIncludeTax,
          taxEnabled: settings.taxEnabled,
          roundOff: settings.roundOff,
        },
      ),
    [cart, billDiscount, redeem, settings.loyaltyPointValue, settings.pricesIncludeTax, settings.taxEnabled, settings.roundOff],
  );
  const lineFor = (productId) => calc.lines.find((l) => l.productId === productId);
  const totalQty = cart.reduce((s, i) => s + i.quantity, 0);

  const refreshCartPrices = async () => {
    const response = await billAPI.preview({
      items: cart.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        discount: num(item.discount),
      })),
    });
    const { prices, unavailableProductIds = [] } = response.data.data;
    if (!Array.isArray(prices)) throw new Error("The server did not return current product prices");
    if (unavailableProductIds.length) {
      toast.error("Some products are no longer available. Remove them before billing.");
      return false;
    }

    const latestById = new Map(prices.map((item) => [Number(item.productId), item]));
    if (cart.some((item) => !latestById.has(Number(item.productId)))) {
      toast.error("Could not verify every product price. Please refresh the cart and try again.");
      return false;
    }

    const changed = cart.some((item) => {
      const latest = latestById.get(Number(item.productId));
      return Math.round(num(item.price) * 100) !== Math.round(num(latest.price) * 100);
    });
    setCart((current) =>
      current.map((item) => {
        const latest = latestById.get(Number(item.productId));
        const price = num(latest.price);
        const taxRate = num(latest.taxRate);
        return { ...item, price, taxRate };
      }),
    );
    if (changed) toast("Product prices were updated. Review the new total before confirming.", { icon: "ℹ️" });
    return true;
  };

  const paymentList = checkout.split
    ? Object.entries(checkout.payments)
        .filter(([, v]) => num(v) > 0)
        .map(([method, amount]) => ({ method, amount: num(amount) }))
    : checkout.method === "cash" && num(checkout.tendered) > 0
      ? [{ method: "cash", amount: num(checkout.tendered) }]
      : [{ method: checkout.method, amount: calc.totalAmount }];
  const tendered = paymentList.filter((p) => p.method !== "credit").reduce((s, p) => s + p.amount, 0);
  const change = Math.max(0, tendered - calc.totalAmount);
  const due = Math.max(0, Math.round((calc.totalAmount - tendered) * 100) / 100);
  // Credit was asked for explicitly if a credit line is in the payment list — which covers
  // both the Credit button and a credit amount typed into the split form. Anything else
  // that leaves a balance needs the cashier to tick the confirmation below.
  const creditChosen = paymentList.some((p) => p.method === "credit");

  // ── Submit ─────────────────────────────────────────────────────────────────
  const submitBill = async () => {
    if (!online) return toast.error("Counter Paused: Cannot submit sale while offline. Connection to server is required.", { id: "offline-submit-blocked" });
    if (!cart.length || submitting) return;

    // A shortfall is only ever a credit sale when the cashier has ticked the box. The
    // server enforces the same rule; this just explains it before the round trip.
    if (due > 0 && !checkout.acceptDue && !creditChosen) {
      setCartOpen(false);
      return toast.error(`Short by ${formatCurrency(due)} — collect the full amount, or tick "Put the balance on credit".`);
    }
    const cleanedPhone = cleanPhone(custPhone);
    if (cleanedPhone && !isValidPhone(cleanedPhone)) {
      return toast.error("Enter a valid 10-digit mobile number for the customer");
    }
    if (due > 0 && !cleanedPhone && !customer) {
      return toast.error("Enter the customer's phone number for a credit / due sale");
    }
    if (due > 0 && customer && customer.creditLimit !== null && customer.creditLimit !== undefined) {
      const custLimit = num(customer.creditLimit);
      const newDue = num(customer.balance) + due;
      if (custLimit <= 0 && newDue > 0) {
        return toast.error(`Credit sale not allowed for ${customer.name} (Credit limit is ₹0.00). Only owners & managers can grant credit limits.`);
      }
      if (newDue > custLimit) {
        const room = Math.max(0, custLimit - num(customer.balance));
        return toast.error(`Credit limit exceeded for ${customer.name}. Limit is ${formatCurrency(custLimit)}, already due ${formatCurrency(customer.balance)} — only ${formatCurrency(room)} more can go on credit.`);
      }
    }

    setSubmitting(true);
    try {
      const res = await billAPI.create({
        // Same key for every retry of this sale — the server returns the original bill
        // rather than creating a second one and taking the stock down twice.
        clientRef: clientRef.current,
        items: cart.map((i) => ({ productId: i.productId, expectedPrice: i.price, quantity: i.quantity, discount: num(i.discount) })),
        customerId: customer?.id,
        customerName: custName || undefined,
        customerPhone: cleanedPhone || undefined,
        customerGstNumber: checkout.customerGst?.trim() || undefined,
        discountAmount: checkout.discountType === "amount" ? num(checkout.discountValue) : 0,
        discountPercent: checkout.discountType === "percent" ? num(checkout.discountValue) : 0,
        redeemPoints: redeem || 0,
        payments: paymentList,
        acceptDue: !!checkout.acceptDue,
        notes: checkout.notes || undefined,
        heldBillId: heldId || undefined,
      });
      const bill = res.data.data.bill;
      if (res.data.duplicate) toast("This sale was already saved — showing the original bill", { icon: "ℹ️" });
      setLastBill(bill);
      setPrevBill(bill);
      setCheckoutOpen(false);
      resetSale();
      if (heldId) loadHeld();
      if (settings.autoPrintAfterSale) printReceipt(bill, settings);
    } catch (err) {
      const status = err?.response?.status;
      if (err?.response?.data?.code === "PRICE_CHANGED") {
        try {
          await refreshCartPrices();
        } catch (refreshError) {
          toast.error(getErrorMessage(refreshError));
        }
        toast.error("A product price changed before the sale was saved. Review the updated total and confirm again.");
      } else if (!err?.response) {
        // Nothing came back: the bill may or may not have been written. Keeping the same
        // clientRef means pressing Confirm again is safe either way.
        toast.error("No answer from the server — check the connection and press Confirm again. The bill will not be duplicated.", {
          duration: 7000,
        });
      } else if (status === 409 || status === 429) {
        toast.error(getErrorMessage(err), { duration: 6000 });
      } else {
        toast.error(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openCheckout = async () => {
    if (!online) return toast.error("Counter Paused: Selling is stopped while offline. Connection to server is required.", { id: "offline-selling-paused" });
    if (!cart.length) return;
    if (refreshingPrices) return;
    setRefreshingPrices(true);
    try {
      if (!(await refreshCartPrices())) return;
      setCartOpen(false);
      setCheckout((c) => ({ ...c, method: methods.includes(c.method) ? c.method : methods[0] }));
      setCheckoutOpen(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setRefreshingPrices(false);
    }
  };

  // ── Keyboard: USB scanner (typing outside inputs) + shortcuts ─────────────
  const handlersRef = useRef({});
  handlersRef.current = { handleScan, openCheckout, holdCurrent, submitBill, checkoutOpen, online };
  useEffect(() => {
    const onKey = (e) => {
      const h = handlersRef.current;
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "F4") {
        e.preventDefault();
        if (!h.online) {
          toast.error("Cannot hold bill while offline: connection to server is required.", { id: "hold-offline" });
          return;
        }
        h.holdCurrent();
        return;
      }
      if (e.key === "F9" || e.key === "F12") {
        e.preventDefault();
        if (!h.online) {
          toast.error("Counter Paused: Cannot checkout while offline. Billing will resume once connection is restored.", { id: "offline-checkout-blocked" });
          return;
        }
        if (h.checkoutOpen) h.submitBill();
        else h.openCheckout();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Enter") {
        if (usbBuffer.current.length > 3) {
          const code = usbBuffer.current;
          usbBuffer.current = "";
          clearTimeout(usbTimer.current);
          h.handleScan(code);
        }
        return;
      }
      if (e.key.length === 1) {
        usbBuffer.current += e.key;
        clearTimeout(usbTimer.current);
        usbTimer.current = setTimeout(() => {
          usbBuffer.current = "";
        }, 100);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pointsValue = customer ? num(customer.loyaltyPoints) * num(settings.loyaltyPointValue, 1) : 0;

  return (
    <div className="billing-layout">
      {/* ── Left panel ── */}
      <div className="billing-main">
        <Breadcrumbs />
        {!online && (
          <div className="no-print" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 16px", background: "var(--danger-light)", border: "1px solid var(--danger)", borderRadius: 10, marginBottom: 16, color: "var(--danger)", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <WifiOff size={18} style={{ flexShrink: 0 }} />
              <div>
                <strong style={{ fontSize: 13.5, display: "block" }}>Counter Paused — Offline</strong>
                <span style={{ fontSize: 12.5, opacity: 0.9 }}>Unable to reach the billing server. Selling is stopped to protect stock levels &amp; sequential invoice numbering. Scanned cart items are preserved.</span>
              </div>
            </div>
            <button onClick={recheck} disabled={isChecking} className="btn-ghost" style={{ padding: "6px 12px", borderColor: "var(--danger)", color: "var(--danger)", background: "var(--bg-card)", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 500 }}>
              <RefreshCw size={13} className={isChecking ? "spin" : ""} /> {isChecking ? "Checking..." : "Retry Connection"}
            </button>
          </div>
        )}
        {/* Header & Action Controls */}
        <section className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 style={{ fontSize: "clamp(24px, 4.5vw, 28px)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em", lineHeight: 1.2 }}>
                Billing
              </h1>
              <p className="no-print text-[13px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                <span className="hidden sm:inline">F2 search · F4 hold · F9 checkout · scan anywhere</span>
                <span className="sm:hidden">Search or scan to add items</span>
              </p>
            </div>
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-secondary)", boxShadow: "var(--shadow)" }}
            >
              <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: online ? "var(--accent)" : "var(--danger)" }} />
              {online ? "Register #01" : "Offline"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {/* Printers run out of paper mid-queue; this reprints without leaving the till */}
            {prevBill && (
              <button
                type="button"
                className="h-11 px-3 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold cursor-pointer"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)", boxShadow: "var(--shadow)" }}
                title={`Reprint ${prevBill.billNumber}`}
                onClick={() => {
                  if (!printReceipt(prevBill, settings)) toast.error("Could not open the print dialog");
                }}
              >
                <Printer size={15} style={{ color: "var(--accent-dark)" }} />
                <span>Reprint</span>
                <span className="hidden sm:inline font-mono text-[11px]" style={{ opacity: 0.7 }}>
                  {prevBill.billNumber}
                </span>
              </button>
            )}
            <div className="grid grid-cols-2 sm:flex gap-2 flex-1 sm:flex-initial">
              <button
                type="button"
                onClick={() => { setHeldOpen(true); loadHeld(heldPage); }}
                className="h-11 px-3.5 rounded-xl flex items-center justify-center gap-2 text-[13.5px] font-semibold cursor-pointer active:scale-[0.98] transition-all"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)", boxShadow: "var(--shadow)" }}
              >
                <PlayCircle size={16} style={{ color: "var(--accent-dark)" }} />
                <span>Held ({heldTotal})</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCamera(!showCamera)}
                className="h-11 px-3.5 rounded-xl flex items-center justify-center gap-2 text-[13.5px] font-semibold cursor-pointer active:scale-[0.98] transition-all"
                style={
                  showCamera
                    ? { background: "var(--success-light)", color: "var(--success)", border: "1px solid var(--success)" }
                    : { background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)", boxShadow: "var(--shadow)" }
                }
              >
                {showCamera ? <Camera size={16} /> : <CameraOff size={16} style={{ color: "var(--text-muted)" }} />}
                <span>{showCamera ? "Camera on" : "Camera off"}</span>
              </button>
            </div>
          </div>
        </section>

        {showCamera && (
          <div className="card" style={{ padding: 18 }}>
            <BarcodeScanner active={showCamera} onScan={handleScan} onError={(e) => toast.error(e)} height={300} />
          </div>
        )}

        {/* Hero Product Search Bar */}
        <div className="relative">
          <div
            className="relative flex items-center w-full h-[52px] rounded-xl"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              boxShadow: "0 4px 16px -2px rgba(var(--accent-rgb), 0.16)",
            }}
          >
            <Search size={19} style={{ position: "absolute", left: 14, color: "var(--accent-dark)", pointerEvents: "none", zIndex: 1 }} />
            {searching && <Spinner size={14} style={{ position: "absolute", right: 50, top: "50%", marginTop: -7 }} />}
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                doSearch(e.target.value);
              }}
              onKeyDown={onSearchKey}
              placeholder="Search product name / scan or type barcode, then Enter…"
              className="w-full h-full bg-transparent border-0 outline-none text-[14.5px] pl-11 pr-12"
              style={{ color: "var(--text-primary)" }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => setShowCamera(!showCamera)}
              aria-label="Scan barcode with camera"
              className="absolute right-2 w-9 h-9 rounded-lg flex items-center justify-center border-0 cursor-pointer active:scale-90 transition-transform"
              style={{ background: "var(--bg-secondary)", color: "var(--accent-dark)" }}
            >
              <ScanLine size={18} />
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="card fade-in-fast" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 20, overflow: "hidden", boxShadow: "0 8px 24px rgba(0,0,0,0.15)" }}>
              {searchResults.map((p, i) => {
                const out = num(p.quantity) <= 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    onMouseEnter={() => setActiveIdx(i)}
                    disabled={out}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "11px 16px",
                      background: i === activeIdx ? "var(--bg-sunken)" : "none",
                      border: "none",
                      borderBottom: i < searchResults.length - 1 ? "1px solid var(--border)" : "none",
                      cursor: out ? "not-allowed" : "pointer",
                      opacity: out ? 0.5 : 1,
                      textAlign: "left",
                      color: "inherit",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 13.5, color: "var(--text-primary)", fontWeight: 500 }}>{p.name}</p>
                      <p style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 1 }}>{[p.brand, p.category, p.barcode].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                        {num(p.mrp) > num(p.price) && <span style={{ fontSize: 11, color: "var(--text-muted)", textDecoration: "line-through", ...mono }}>{formatCurrency(p.mrp)}</span>}
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)", ...mono }}>{formatCurrency(p.price)}</span>
                      </div>
                      <p style={{ fontSize: 11, color: num(p.quantity) <= num(p.reorderLevel) ? "var(--accent-dark)" : "var(--text-muted)", marginTop: 1 }}>
                        {formatQty(p.quantity, p.unit)} left
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Collapsible Customer Card */}
        <section
          className="rounded-2xl p-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}
        >
          <button
            type="button"
            onClick={() => setCustomerOpen((v) => !v)}
            className="w-full flex items-center justify-between text-left bg-transparent border-0 p-0 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ background: "var(--bg-sunken)", color: "var(--accent-dark)" }}
              >
                <User size={16} />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[14.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
                    {customer ? customer.name : "Customer"}
                  </span>
                  {settings.loyaltyEnabled && (
                    <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--accent-dark)" }}>
                      Rewards
                    </span>
                  )}
                </div>
                <span className="text-[12px] truncate" style={{ color: "var(--text-muted)" }}>
                  {customer ? `${customer.phone || ""} · ${customer.totalBills} visits` : "Optional — needed for credit & points"}
                </span>
              </div>
            </div>
            <ChevronDown
              size={18}
              style={{
                color: "var(--text-muted)",
                transform: customerOpen ? "rotate(180deg)" : "none",
                transition: "transform 0.2s",
                flexShrink: 0,
              }}
            />
          </button>

          {customerOpen && (
            <div className="mt-3.5 pt-3 flex flex-col gap-3" style={{ borderTop: "1px solid var(--border)" }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <input
                    className="input-field"
                    type="tel"
                    placeholder="Phone number"
                    value={custPhone}
                    onChange={(e) => {
                      setCustPhone(cleanPhone(e.target.value));
                      setCustomer(null);
                    }}
                    onBlur={() => lookupCustomer(custPhone)}
                    onKeyDown={(e) => e.key === "Enter" && lookupCustomer(custPhone)}
                  />
                  {lookingUp && <Spinner size={13} style={{ position: "absolute", right: 10, top: "50%", marginTop: -6 }} />}
                </div>
                <input className="input-field" placeholder="Name" value={custName} onChange={(e) => setCustName(e.target.value)} />
              </div>
              {customer ? (
                <div style={{ display: "flex", gap: 14, fontSize: 12.5, color: "var(--text-secondary)", flexWrap: "wrap" }}>
                  <span>
                    ✓ <b>{customer.name}</b> · {customer.totalBills} visits
                  </span>
                  {settings.loyaltyEnabled && (
                    <span style={{ color: "var(--accent-dark)" }}>
                      <Gift size={12} style={{ verticalAlign: -2 }} /> {num(customer.loyaltyPoints)} pts ({formatCurrency(pointsValue)})
                    </span>
                  )}
                  {num(customer.balance) > 0 && <span style={{ color: "var(--danger)" }}>Due {formatCurrency(customer.balance)}</span>}
                  {num(customer.balance) < 0 && <span style={{ color: "var(--success)" }}>Advance {formatCurrency(-num(customer.balance))}</span>}
                  {customer.creditLimit === null ? (
                    <span style={{ color: "var(--accent)" }}>Credit: Unlimited</span>
                  ) : num(customer.creditLimit) > 0 ? (
                    <span>Credit limit: {formatCurrency(customer.creditLimit)}</span>
                  ) : (
                    <span style={{ color: "var(--text-muted)" }}>Credit: ₹0.00</span>
                  )}
                </div>
              ) : (
                custPhone.trim().length >= 6 &&
                !lookingUp && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>New customer — will be saved with this bill.</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* ── Mobile: floating espresso cart bar above bottom nav ── */}
      <div className="billing-bar no-print">
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          disabled={!cart.length}
          aria-label="View"
          className="flex items-center gap-2.5 min-w-0 flex-1 bg-transparent border-0 p-0 text-left cursor-pointer"
          style={{ color: "#fffdf9" }}
        >
          <div className="relative flex items-center justify-center shrink-0">
            <ShoppingCart size={20} style={{ color: "var(--accent, #bf9c5a)" }} />
            {cart.length > 0 && (
              <span
                className="tabular"
                style={{
                  position: "absolute",
                  top: -6,
                  right: -8,
                  background: "var(--accent, #bf9c5a)",
                  color: "#ffffff",
                  fontSize: 10,
                  fontWeight: 700,
                  minWidth: 16,
                  height: 16,
                  padding: "0 4px",
                  borderRadius: 99,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {cart.length}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold truncate" style={{ color: "#fffdf9", lineHeight: 1.2 }}>
              {cart.length ? `${cart.length} item${cart.length === 1 ? "" : "s"} · ${formatQty(totalQty)} qty` : "Cart is empty"}
            </p>
            <p className="tabular text-[11.5px]" style={{ color: "rgba(255,253,249,0.72)", lineHeight: 1.2 }}>
              {formatCurrency(calc.totalAmount)}
            </p>
          </div>
          {cart.length > 0 && <ChevronUp size={16} style={{ color: "rgba(255,253,249,0.8)", flexShrink: 0 }} />}
        </button>

        <button
          type="button"
          onClick={openCheckout}
          disabled={!cart.length || !online || refreshingPrices}
          className="h-9 px-3.5 rounded-xl font-semibold text-[13px] flex items-center gap-1.5 border-0 shrink-0 cursor-pointer"
          style={{
            background: "var(--accent, #bf9c5a)",
            color: "var(--accent-contrast, #ffffff)",
            opacity: !cart.length || !online || refreshingPrices ? 0.55 : 1,
            cursor: !cart.length || !online || refreshingPrices ? "not-allowed" : "pointer",
          }}
        >
          <Receipt size={14} />
          <span>{refreshingPrices ? "Checking..." : "Pay"}</span>
        </button>
      </div>

      {/* Backdrop behind the mobile cart sheet */}
      {cartOpen && <div className="billing-cart-backdrop no-print" onClick={() => setCartOpen(false)} />}

      {/* ── Right: Cart (docked on desktop, full-height bottom sheet on mobile) ── */}
      <div className={`billing-cart${cartOpen ? " open" : ""}`}>
        {/* Grab handle on mobile */}
        <div className="w-full pt-2.5 pb-1 flex justify-center lg:hidden">
          <div className="w-9 h-1 rounded-full" style={{ background: "var(--border-strong)" }} />
        </div>

        <div style={{ padding: "12px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: "rgba(var(--accent-rgb), 0.16)", color: "var(--accent-dark)" }}>
              <ShoppingCart size={17} />
            </div>
            
            {cart.length > 0 && (
              <span className="tabular" style={{ background: "var(--accent)", color: "var(--accent-contrast)", fontSize: 11.5, fontWeight: 700, minWidth: 22, height: 22, padding: "0 6px", borderRadius: 99, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {cart.length}
              </span>
            )}
            {heldId && <span style={{ fontSize: 11, color: "var(--accent-dark)" }}>(resumed)</span>}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
            {cart.length > 0 && (
              <>
                <button
                  onClick={holdCurrent}
                  disabled={!online}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
                  style={{
                    background: "var(--bg-secondary)",
                    border: "1px solid rgba(var(--accent-rgb), 0.3)",
                    color: !online ? "var(--text-muted)" : "var(--accent-dark)",
                    opacity: !online ? 0.5 : 1,
                  }}
                  title={!online ? "Cannot hold bill while offline" : "Hold current bill"}
                >
                  <PauseCircle size={14} /> Hold
                </button>
                <button
                  onClick={() => setClearCartConfirm(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
                  style={{
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--border)",
                    color: "var(--text-muted)",
                  }}
                >
                  <Trash2 size={13} /> Clear
                </button>
              </>
            )}
            <button
              className="billing-cart-close w-9 h-9 rounded-full items-center justify-center border-0 cursor-pointer"
              aria-label="Close cart"
              onClick={() => setCartOpen(false)}
              style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px", minHeight: 0, background: "var(--bg-secondary)" }}>
          {cart.length === 0 ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 220, gap: 8 }}>
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <ShoppingCart size={26} style={{ color: "var(--text-muted)" }} />
              </div>
              <p style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>Cart is empty</p>
              <p style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Scan or search a product</p>
            </div>
          ) : (
            cart.map((item) => (
              <CartItem
                key={item.productId}
                item={item}
                line={lineFor(item.productId)}
                onQty={updateQty}
                onDiscount={setItemDiscount}
                onRemove={removeFromCart}
                canDiscount={canDiscount}
              />
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div style={{ padding: "14px 18px", borderTop: "1px solid var(--border)", background: "var(--bg-card)", flexShrink: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, fontSize: 13, color: "var(--text-secondary)" }}>
              <Row label={`Subtotal (${formatQty(totalQty)} qty)`} value={formatCurrency(calc.subtotal)} />
              {calc.itemDiscount > 0 && <Row label="Item discounts" value={`−${formatCurrency(calc.itemDiscount)}`} color="var(--success)" />}
              {settings.taxEnabled && calc.taxAmount > 0 && <Row label={`${settings.taxLabel || "GST"}${settings.pricesIncludeTax ? " (included)" : ""}`} value={formatCurrency(calc.taxAmount)} />}
              {calc.roundOff !== 0 && <Row label="Round off" value={formatCurrency(calc.roundOff)} />}
              <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 19, fontWeight: 700, color: "var(--text-primary)" }}>
                <span>Total</span>
                <span className="tabular" style={{ ...mono, color: "var(--text-primary)" }}>{formatCurrency(calc.totalAmount)}</span>
              </div>
            </div>
            <button
              onClick={openCheckout}
              disabled={!cart.length || !online || refreshingPrices}
              className="w-full h-12 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 border-0 cursor-pointer shadow-md active:scale-[0.99] transition-transform tabular-nums"
              style={{
                background: "var(--espresso, #2a2118)",
                color: "#fffdf9",
                opacity: !online || refreshingPrices ? 0.6 : 1,
                cursor: !online || refreshingPrices ? "not-allowed" : "pointer",
              }}
            >
              {!online ? (
                <>
                  <WifiOff size={16} /> Selling Paused (Offline)
                </>
              ) : (
                <>
                  <Receipt size={17} /> {refreshingPrices ? "Checking prices..." : `Checkout (F9) • ${formatCurrency(calc.totalAmount)}`}
                </>
              )}
            </button>
            <div className="flex items-center justify-center gap-1.5 mt-2.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              <ShieldCheck size={13} />
              <span>Terminal Ready • Register #01 Active</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Checkout modal ── */}
      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        online={online}
        cart={cart}
        custName={custName}
        custPhone={custPhone}
        calc={calc}
        canDiscount={canDiscount}
        checkout={checkout}
        setCheckout={setCheckout}
        settings={settings}
        customer={customer}
        methods={methods}
        tendered={tendered}
        change={change}
        due={due}
        creditChosen={creditChosen}
        submitting={submitting}
        submitBill={submitBill}
      />

      <Modal isOpen={heldOpen} onClose={() => setHeldOpen(false)} title="Held bills" maxWidth={460}>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>Held bills expire automatically after 7 days.</p>
        {held.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center", padding: 20 }}>No bills on hold</p>
        ) : (
          <>
          {held.map((h) => {
            const total = (h.cart || []).reduce((s, i) => s + num(i.price) * num(i.quantity) - num(i.discount), 0);
            return (
              <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 13.5, fontWeight: 500 }}>{h.label}</p>
                  <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {(h.cart || []).length} items · {formatCurrency(total)} · by {h.createdBy}
                  </p>
                </div>
                <button className="btn-primary" style={{ padding: "6px 12px" }} onClick={() => resumeHeld(h)}>
                  Resume
                </button>
                <button
                  className="btn-ghost"
                  style={{ padding: "6px 8px" }}
                  aria-label="Delete held bill"
                  onClick={async () => {
                    try {
                      await billAPI.deleteHeld(h.id);
                      loadHeld(heldPage);
                    } catch (err) {
                      toast.error(getErrorMessage(err));
                    }
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
          {heldPages > 1 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 12 }}>
              <button className="btn-ghost" disabled={heldPage <= 1} onClick={() => loadHeld(heldPage - 1)}>Previous</button>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Page {heldPage} of {heldPages}</span>
              <button className="btn-ghost" disabled={heldPage >= heldPages} onClick={() => loadHeld(heldPage + 1)}>Next</button>
            </div>
          )}
          </>
        )}
      </Modal>

      {/* ── Success ── */}
      <Modal isOpen={!!lastBill} onClose={() => setLastBill(null)} title="Sale complete" maxWidth={380}>
        {lastBill && (
          <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <div style={{ width: 52, height: 52, borderRadius: "50%", background: "var(--success-light)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CheckCircle size={24} style={{ color: "var(--success)" }} />
            </div>
            <div className="card-sunken" style={{ padding: "14px 20px", width: "100%" }}>
              <p style={{ ...mono, fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>{lastBill.billNumber}</p>
              <p style={{ fontSize: 24, fontWeight: 600, color: "var(--text-primary)", ...mono }}>{formatCurrency(lastBill.totalAmount)}</p>
              <p style={{ fontSize: 11.5, color: "var(--text-muted)", fontStyle: "italic", marginTop: 2 }}>{amountToWords(lastBill.totalAmount)}</p>
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>
                {PAYMENT_LABELS[lastBill.paymentMethod] || lastBill.paymentMethod}
                {num(lastBill.changeReturned) > 0 && ` · Change ${formatCurrency(lastBill.changeReturned)}`}
              </p>
              {num(lastBill.dueAmount) > 0 && <p style={{ fontSize: 13, color: "var(--danger)", marginTop: 4 }}>Due: {formatCurrency(lastBill.dueAmount)}</p>}
              {num(lastBill.loyaltyEarned) > 0 && <p style={{ fontSize: 12.5, color: "var(--accent-dark)", marginTop: 4 }}>+{num(lastBill.loyaltyEarned)} loyalty points</p>}
            </div>
            <div style={{ display: "flex", gap: 8, width: "100%" }}>
              <button
                className="btn-ghost"
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => {
                  if (!printReceipt(lastBill, settings)) toast.error("Could not open the print dialog");
                }}
              >
                <Printer size={14} /> Print
              </button>
              <button
                className="btn-ghost"
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => openInvoice(lastBill.id).catch((e) => toast.error(getErrorMessage(e)))}
              >
                <FileText size={14} /> PDF
              </button>
            </div>
            <button
              className="btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => {
                setLastBill(null);
                setTimeout(() => searchRef.current?.focus(), 50);
              }}
              autoFocus
            >
              New bill
            </button>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        isOpen={!!heldBillToResume}
        onClose={() => setHeldBillToResume(null)}
        onConfirm={() => {
          const heldBill = heldBillToResume;
          setHeldBillToResume(null);
          if (heldBill) applyHeldBill(heldBill);
        }}
        title="Replace current cart?"
        message="This replaces the items in your current cart with the held bill. The current cart will be cleared."
      />
      <ConfirmDialog
        isOpen={clearCartConfirm}
        onClose={() => setClearCartConfirm(false)}
        onConfirm={() => {
          setClearCartConfirm(false);
          resetSale();
        }}
        title="Clear the cart?"
        message="This removes all items and customer details from the current bill."
      />
    </div>
  );
}

function Row({ label, value, color, bold }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", color: color || "inherit", fontWeight: bold ? 600 : 400 }}>
      <span>{label}</span>
      <span style={mono}>{value}</span>
    </div>
  );
}
