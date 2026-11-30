// src/components/billing/Transactions.jsx — sales history: view, reprint, return, cancel
import React, { useState, useEffect, useCallback, useRef } from "react";
import ReactDOM from "react-dom";
import toast from "react-hot-toast";
import { FileText, XCircle, Printer, RotateCcw, Download, Search, SlidersHorizontal, X, Check, Calendar } from "lucide-react";
import { billAPI, openInvoice, newClientRef } from "../../services/api";
import { formatCurrency, formatDateTime, formatQty, getErrorMessage, num, PAYMENT_LABELS, paymentColor, downloadCSV, debounce, numericOnly, blockNonNumericKeys, amountToWords, ymd } from "../../utils/helpers";
import { printReceipt } from "../../utils/receipt";
import { PageLoader, EmptyState, Modal, Page, Pagination, Pill, Table, Th, Td, SearchInput, Spinner, FormField } from "../shared/UI";
import { useSettings } from "../../context/SettingsContext";
import { useAuth } from "../../context/AuthContext";

const STATUS = {
  completed: ["success", "Completed"],
  cancelled: ["danger", "Cancelled"],
  partially_returned: ["warning", "Part returned"],
  returned: ["info", "Returned"],
};

export default function Transactions() {
  const { settings } = useSettings();
  const { can } = useAuth();
  const [bills, setBills] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ search: "", startDate: "", endDate: "", status: "", paymentMethod: "", due: false });
  const [queryFilters, setQueryFilters] = useState(filters);
  const [selected, setSelected] = useState(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState(filters);

  const load = useCallback(async (p, f) => {
    setLoading(true);
    try {
      const params = { page: p, limit: 20 };
      Object.entries(f).forEach(([k, v]) => {
        if (v) params[k] = v === true ? "true" : v;
      });
      const res = await billAPI.getAll(params);
      setBills(res.data.data.bills);
      setPages(res.data.data.pages);
      setTotal(res.data.data.total);
      setSummary(res.data.data.summary);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(page, queryFilters);
  }, [page, queryFilters, load]);

  useEffect(() => {
    if (!filterSheetOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setFilterSheetOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [filterSheetOpen]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const debouncedSearch = useCallback(
    debounce((next) => {
      setPage(1);
      setQueryFilters(next);
    }, 350),
    [],
  );
  const setFilter = (k, v, instant = true) => {
    const next = { ...filters, [k]: v };
    setFilters(next);
    if (k === "search") debouncedSearch(next);
    else if (instant) {
      setPage(1);
      setQueryFilters(next);
    }
  };

  const openBill = async (bill) => {
    setSelected(bill);
    try {
      const r = await billAPI.getById(bill.id);
      setSelected(r.data.data.bill);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await billAPI.cancel(selected.id, cancelReason);
      toast.success("Bill cancelled, stock restored");
      setCancelOpen(false);
      setCancelReason("");
      setSelected(null);
      load(page, queryFilters);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCSV = () =>
    downloadCSV(`sales_page${page}.csv`, [
      ["Bill", "Date", "Customer", "Phone", "Items", "Payment", "Total", "Due", "Status"],
      ...bills.map((b) => [b.billNumber, formatDateTime(b.createdAt), b.customerName, b.customerPhone, b.items?.length, b.paymentMethod, b.totalAmount, b.dueAmount, b.status]),
    ]);

  const canCancel = can("owner", "manager") || settings.cashierCanCancel;
  const activeFilterCount = [filters.startDate, filters.endDate, filters.status, filters.paymentMethod, filters.due].filter(Boolean).length;

  const getPresetRange = (period) => {
    const today = new Date();
    const to = ymd(today);
    if (period === "yesterday") {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const d = ymd(y);
      return { startDate: d, endDate: d };
    }
    if (period === "week") {
      const w = new Date(today);
      w.setDate(w.getDate() - 6);
      return { startDate: ymd(w), endDate: to };
    }
    if (period === "month") {
      const m = new Date(today);
      m.setDate(m.getDate() - 29);
      return { startDate: ymd(m), endDate: to };
    }
    return { startDate: to, endDate: to };
  };

  const isPresetActive = (period) => {
    const { startDate, endDate } = getPresetRange(period);
    return draftFilters.startDate === startDate && draftFilters.endDate === endDate;
  };

  const openFilterSheet = () => {
    setDraftFilters(filters);
    setFilterSheetOpen(true);
  };

  const applyPreset = (period) => {
    if (isPresetActive(period)) {
      setDraftFilters((f) => ({ ...f, startDate: "", endDate: "" }));
      return;
    }
    const { startDate, endDate } = getPresetRange(period);
    setDraftFilters((f) => ({ ...f, startDate, endDate }));
  };

  const applyDraftFilters = () => {
    setFilters(draftFilters);
    setPage(1);
    setQueryFilters(draftFilters);
    setFilterSheetOpen(false);
  };

  const clearAllFilters = () => {
    const empty = { search: "", startDate: "", endDate: "", status: "", paymentMethod: "", due: false };
    setFilters(empty);
    setDraftFilters(empty);
    setPage(1);
    setQueryFilters(empty);
    setFilterSheetOpen(false);
  };

  const filterSheet =
    filterSheetOpen &&
    ReactDOM.createPortal(
      <div className="fixed inset-0 flex flex-col justify-end" style={{ zIndex: 9999 }}>
        <div
          className="absolute inset-0 backdrop-blur-sm"
          style={{ background: "rgba(29, 23, 17, 0.45)" }}
          onClick={() => setFilterSheetOpen(false)}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sales Filters"
          className="relative z-10 w-full max-w-lg mx-auto rounded-t-[24px] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          style={{ background: "var(--bg-card)", borderTop: "1px solid var(--border)" }}
        >
          <div className="w-full flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 rounded-full" style={{ background: "var(--border-strong)" }} />
          </div>
          <div className="h-14 px-4 flex items-center justify-between shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={18} style={{ color: "var(--accent-dark)" }} />
              <h2 className="text-[17px] font-bold" style={{ fontFamily: "inherit", color: "var(--text-primary)" }}>
                Sales Filters
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close filters"
              onClick={() => setFilterSheetOpen(false)}
              className="w-9 h-9 rounded-full flex items-center justify-center border-0 cursor-pointer"
              style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Quick Presets */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
                Quick Presets
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  ["today", "Today"],
                  ["yesterday", "Yesterday"],
                  ["week", "7 Days"],
                  ["month", "Month"],
                ].map(([k, lbl]) => {
                  const active = isPresetActive(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => applyPreset(k)}
                      className="h-10 rounded-xl text-[12.5px] font-semibold border-0 cursor-pointer transition-colors"
                      style={{
                        background: active ? "var(--espresso, #2a2118)" : "var(--bg-sunken)",
                        color: active ? "#fffdf9" : "var(--text-primary)",
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Date Range */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <label className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                  <Calendar size={12} /> From date
                </label>
                <input
                  type="date"
                  value={draftFilters.startDate}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, startDate: e.target.value }))}
                  className="input-field w-full min-w-0"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <label className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                  <Calendar size={12} /> To date
                </label>
                <input
                  type="date"
                  value={draftFilters.endDate}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, endDate: e.target.value }))}
                  className="input-field w-full min-w-0"
                />
              </div>
            </div>

            {/* Status */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
                Status
              </label>
              <select
                value={draftFilters.status}
                onChange={(e) => setDraftFilters((f) => ({ ...f, status: e.target.value }))}
                className="input-field w-full"
              >
                <option value="">All status</option>
                {Object.entries(STATUS).map(([k, [, l]]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            {/* Payment */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
                Payment
              </label>
              <select
                value={draftFilters.paymentMethod}
                onChange={(e) => setDraftFilters((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="input-field w-full"
              >
                <option value="">All payments</option>
                {["cash", "upi", "card", "credit", "split", "wallet", "cheque", "other"].map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            {/* Due only toggle card */}
            <label
              className="flex items-center justify-between p-3.5 rounded-xl cursor-pointer"
              style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
            >
              <div className="flex flex-col pr-2 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[14.5px] font-semibold" style={{ color: "var(--text-primary)" }}>Due only</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase" style={{ background: "var(--danger-light)", color: "var(--danger)" }}>
                    Audit
                  </span>
                </div>
                <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>Show unpaid &amp; partial credit bills</span>
              </div>
              <input
                type="checkbox"
                checked={draftFilters.due}
                onChange={(e) => setDraftFilters((f) => ({ ...f, due: e.target.checked }))}
                className="h-4 w-4 accent-[#785a00] shrink-0"
              />
            </label>
          </div>

          <div
            className="p-4 flex gap-3 items-center shrink-0"
            style={{
              borderTop: "1px solid var(--border)",
              background: "var(--bg-card)",
              paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
            }}
          >
            <button
              type="button"
              onClick={clearAllFilters}
              className="w-1/3 h-12 rounded-xl font-semibold text-[14px] flex items-center justify-center gap-1.5 border-0 cursor-pointer"
              style={{ background: "var(--bg-sunken)", color: "var(--text-secondary)" }}
            >
              <RotateCcw size={15} />
              <span>Clear</span>
            </button>
            <button
              type="button"
              onClick={applyDraftFilters}
              className="flex-1 h-12 rounded-xl font-semibold text-[14.5px] flex items-center justify-center gap-2 border-0 cursor-pointer"
              style={{ background: "var(--espresso, #2a2118)", color: "#fffdf9" }}
            >
              <span>Apply filters</span>
              <Check size={16} />
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );

  return (
    <Page>
      {/* Header Row + Full-Width Summary Pills */}
      <div className="flex flex-col gap-2.5 mb-4">
        <div className="flex items-center justify-between gap-3">
          <h1
            className="min-w-0 truncate"
            style={{
              fontFamily: "inherit",
              fontSize: "clamp(23px, 5vw, 28px)",
              fontWeight: 700,
              color: "var(--text-primary)",
              letterSpacing: "-0.02em",
              lineHeight: 1.2,
            }}
          >
            Sales History
          </h1>

          <button
            type="button"
            onClick={exportCSV}
            disabled={!bills.length}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold shrink-0 cursor-pointer active:scale-95 transition-all"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
              boxShadow: "var(--shadow)",
              opacity: !bills.length ? 0.5 : 1,
            }}
          >
            <Download size={15} style={{ color: "var(--accent-dark)" }} />
            <span>Export</span>
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 tabular-nums">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold"
            style={{ background: "var(--bg-sunken)", color: "var(--text-secondary)", whiteSpace: "nowrap", overflowWrap: "normal" }}
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "var(--accent)" }} />
            <span style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>{total} {total === 1 ? "bill" : "bills"}</span>
          </span>
          {summary && (
            <span
              className="inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono"
              style={{ background: "var(--bg-sunken)", color: "var(--text-primary)", whiteSpace: "nowrap", overflowWrap: "normal" }}
            >
              {formatCurrency(summary.totalAmount)}
            </span>
          )}
          {summary && summary.dueAmount > 0 && (
            <span
              className="inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono"
              style={{ background: "var(--danger-light)", color: "var(--danger)", whiteSpace: "nowrap", overflowWrap: "normal" }}
            >
              due {formatCurrency(summary.dueAmount)}
            </span>
          )}
        </div>
      </div>

      {/* Mobile Search + Filter Sheet Trigger */}
      <div
        className="md:hidden rounded-2xl p-3 mb-3.5 flex flex-col gap-2.5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="relative flex-1 min-w-0 flex items-center h-11 rounded-xl px-3 gap-2"
            style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
          >
            <Search size={16} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilter("search", e.target.value)}
              placeholder="Search bill #, customer..."
              className="w-full min-w-0 bg-transparent border-0 outline-none text-[14px]"
              style={{ color: "var(--text-primary)" }}
            />
            {filters.search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilter("search", "")}
                className="w-6 h-6 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer shrink-0"
                style={{ color: "var(--text-muted)" }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={openFilterSheet}
            aria-label="Filter sales"
            className="relative w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
            style={{
              background: activeFilterCount > 0 ? "var(--espresso, #2a2118)" : "var(--bg-secondary)",
              color: activeFilterCount > 0 ? "#ffffff" : "var(--text-secondary)",
              border: "1px solid var(--border)",
            }}
          >
            <SlidersHorizontal size={18} />
            {activeFilterCount > 0 && (
              <span
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center"
                style={{ background: "var(--accent)", color: "#ffffff" }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Active filter pills on mobile */}
        {activeFilterCount > 0 && (
          <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
            {(filters.startDate || filters.endDate) && (
              <button
                type="button"
                onClick={() => {
                  const next = { ...filters, startDate: "", endDate: "" };
                  setFilters(next);
                  setPage(1);
                  setQueryFilters(next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer"
                style={{ background: "var(--bg-sunken)", color: "var(--text-primary)", whiteSpace: "nowrap" }}
              >
                <span>{filters.startDate || "…"} → {filters.endDate || "…"}</span>
                <X size={12} />
              </button>
            )}
            {filters.status && (
              <button
                type="button"
                onClick={() => setFilter("status", "")}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer"
                style={{ background: "var(--bg-sunken)", color: "var(--text-primary)", whiteSpace: "nowrap" }}
              >
                <span>{STATUS[filters.status]?.[1] || filters.status}</span>
                <X size={12} />
              </button>
            )}
            {filters.paymentMethod && (
              <button
                type="button"
                onClick={() => setFilter("paymentMethod", "")}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer"
                style={{ background: "var(--bg-sunken)", color: "var(--text-primary)", whiteSpace: "nowrap" }}
              >
                <span>{PAYMENT_LABELS[filters.paymentMethod] || filters.paymentMethod}</span>
                <X size={12} />
              </button>
            )}
            {filters.due && (
              <button
                type="button"
                onClick={() => setFilter("due", false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border-0 cursor-pointer"
                style={{ background: "var(--danger-light)", color: "var(--danger)", whiteSpace: "nowrap" }}
              >
                <span>Due only</span>
                <X size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-semibold bg-transparent border-0 cursor-pointer px-1.5 py-1"
              style={{ color: "var(--accent-dark)", whiteSpace: "nowrap" }}
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Desktop Inline Filters */}
      <div className="hidden md:flex card" style={{ padding: "12px 16px", marginBottom: 16, flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        <SearchInput value={filters.search} onChange={(v) => setFilter("search", v)} placeholder="Bill no, customer, phone…" className="filter-control" />
        <input type="date" value={filters.startDate} onChange={(e) => setFilter("startDate", e.target.value)} className="input-field filter-control" />
        <input type="date" value={filters.endDate} onChange={(e) => setFilter("endDate", e.target.value)} className="input-field filter-control" />
        <select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} className="input-field filter-control">
          <option value="">All status</option>
          {Object.entries(STATUS).map(([k, [, l]]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select value={filters.paymentMethod} onChange={(e) => setFilter("paymentMethod", e.target.value)} className="input-field filter-control">
          <option value="">All payments</option>
          {["cash", "upi", "card", "credit", "split", "wallet", "cheque", "other"].map((m) => (
            <option key={m} value={m}>
              {PAYMENT_LABELS[m]}
            </option>
          ))}
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--text-secondary)" }}>
          <input type="checkbox" checked={filters.due} onChange={(e) => setFilter("due", e.target.checked)} style={{ accentColor: "var(--accent)" }} /> Due only
        </label>
        <button className="btn-ghost" style={{ padding: "8px 12px" }} onClick={clearAllFilters}>
          Clear
        </button>
      </div>

      {filterSheet}

      {loading ? (
        <div className="card p-6"><PageLoader /></div>
      ) : bills.length === 0 ? (
        <div className="card"><EmptyState icon={FileText} title="No bills found" description="Bills appear here after checkout" /></div>
      ) : (
        <>
          {/* Mobile Transaction Cards */}
          <div className="flex flex-col gap-2.5 md:hidden tabular-nums">
            {bills.map((bill) => {
              const [tone, label] = STATUS[bill.status] || ["neutral", bill.status];
              return (
                <div
                  key={bill.id}
                  onClick={() => openBill(bill)}
                  className="rounded-2xl p-3.5 shadow-sm flex flex-col gap-2.5 cursor-pointer active:scale-[0.99] transition-transform"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[13.5px] font-bold" style={{ color: "var(--text-primary)" }}>{bill.billNumber}</span>
                        <Pill tone={tone}>{label}</Pill>
                      </div>
                      <p className="text-[12px] mt-1 font-medium" style={{ color: "var(--text-muted)" }}>
                        {formatDateTime(bill.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-[15.5px] font-bold block" style={{ color: "var(--text-primary)", whiteSpace: "nowrap", overflowWrap: "normal" }}>
                        {formatCurrency(bill.totalAmount)}
                      </span>
                      {num(bill.dueAmount) > 0 && (
                        <span className="text-[11px] font-mono font-semibold block mt-0.5" style={{ color: "var(--danger)", whiteSpace: "nowrap", overflowWrap: "normal" }}>
                          due {formatCurrency(bill.dueAmount)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="pt-2.5 flex items-center justify-between flex-wrap text-[12px] gap-x-2 gap-y-1" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                        {bill.customerName || "Walk-in Customer"}
                      </span>
                      {bill.customerPhone && (
                        <span className="font-mono text-[11px] shrink-0" style={{ color: "var(--text-muted)", whiteSpace: "nowrap", overflowWrap: "normal" }}>
                          ({bill.customerPhone})
                        </span>
                      )}
                      <span style={{ color: "var(--text-muted)" }}>•</span>
                      <span className="shrink-0" style={{ color: "var(--text-muted)", whiteSpace: "nowrap", overflowWrap: "normal" }}>
                        {bill.items?.length || 0} {bill.items?.length === 1 ? "item" : "items"}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium shrink-0" style={{ color: "var(--text-primary)", whiteSpace: "nowrap", overflowWrap: "normal" }}>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: paymentColor(bill.paymentMethod) }} />
                      {PAYMENT_LABELS[bill.paymentMethod] || bill.paymentMethod}
                    </span>
                  </div>
                </div>
              );
            })}
            <div className="card overflow-hidden mt-1">
              <Pagination page={page} pages={pages} onChange={setPage} />
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block card" style={{ overflow: "hidden" }}>
            <Table minWidth={820}>
              <thead>
                <tr>
                  <Th>Bill no.</Th>
                  <Th>Date &amp; time</Th>
                  <Th>Customer</Th>
                  <Th align="right">Items</Th>
                  <Th>Payment</Th>
                  <Th align="right">Total</Th>
                  <Th align="center">Status</Th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => {
                  const [tone, label] = STATUS[bill.status] || ["neutral", bill.status];
                  return (
                    <tr key={bill.id} className="table-row-hover" onClick={() => openBill(bill)} style={{ cursor: "pointer" }}>
                      <Td primary mono style={{ fontWeight: 500 }}>
                        {bill.billNumber}
                      </Td>
                      <Td label="Date & time" muted style={{ whiteSpace: "nowrap", fontSize: 12.5 }}>
                        {formatDateTime(bill.createdAt)}
                      </Td>
                      <Td label="Customer">
                        {bill.customerName || <span style={{ color: "var(--text-muted)" }}>—</span>}
                        {bill.customerPhone && <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{bill.customerPhone}</div>}
                      </Td>
                      <Td label="Items" align="right" mono>
                        {bill.items?.length || 0}
                      </Td>
                      <Td label="Payment">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5 }}>
                          <span style={{ width: 7, height: 7, borderRadius: "50%", background: paymentColor(bill.paymentMethod), flexShrink: 0 }} />
                          {PAYMENT_LABELS[bill.paymentMethod] || bill.paymentMethod}
                        </span>
                      </Td>
                      <Td label="Total" align="right" mono style={{ fontWeight: 600 }}>
                        {formatCurrency(bill.totalAmount)}
                        {num(bill.dueAmount) > 0 && <div style={{ fontSize: 11, color: "var(--danger)" }}>due {formatCurrency(bill.dueAmount)}</div>}
                      </Td>
                      <Td label="Status" align="center">
                        <Pill tone={tone}>{label}</Pill>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pages={pages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Detail modal */}
      <Modal isOpen={!!selected && !returnOpen && !cancelOpen} onClose={() => setSelected(null)} title={selected?.billNumber} maxWidth={620}>
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-grid-3" style={{ gap: 8 }}>
              {[
                ["Date", formatDateTime(selected.createdAt)],
                ["Payment", PAYMENT_LABELS[selected.paymentMethod] || selected.paymentMethod],
                ["Cashier", selected.cashierName || "—"],
                ["Customer", selected.customerName || "Walk-in"],
                ["Phone", selected.customerPhone || "—"],
                ["Status", (STATUS[selected.status] || ["neutral", selected.status])[1]],
              ].map(([l, v]) => (
                <div key={l} className="card-sunken" style={{ padding: "8px 12px" }}>
                  <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{l}</p>
                  <p style={{ fontSize: 13.5 }}>{v}</p>
                </div>
              ))}
            </div>
            <Table minWidth={480}>
              <thead>
                <tr>
                  <Th>Item</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Rate</Th>
                  <Th align="right">Amount</Th>
                </tr>
              </thead>
              <tbody>
                {selected.items?.map((item) => (
                  <tr key={item.id}>
                    <Td primary>
                      <p style={{ fontWeight: 500 }}>{item.productName}</p>
                      <p style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {[item.hsnCode && `HSN ${item.hsnCode}`, num(item.taxRate) > 0 && `GST ${num(item.taxRate)}%`, num(item.discount) > 0 && `disc ${formatCurrency(item.discount)}`, num(item.returnedQty) > 0 && `returned ${formatQty(item.returnedQty)}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </Td>
                    <Td label="Qty" align="right" mono>
                      {formatQty(item.quantity, item.unit)}
                    </Td>
                    <Td label="Rate" align="right" mono>
                      {formatCurrency(item.unitPrice)}
                    </Td>
                    <Td label="Amount" align="right" mono>
                      {formatCurrency(item.totalPrice)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="card-sunken" style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 5, fontSize: 13 }}>
              {[
                ["Subtotal", selected.subtotal],
                ["Item discount", -num(selected.itemDiscount)],
                ["Bill discount", -num(selected.discountAmount)],
                ["Loyalty discount", -num(selected.loyaltyDiscount)],
                [`${settings.taxLabel || "GST"}${selected.pricesIncludeTax ? " (incl.)" : ""}`, selected.taxAmount],
                ["Round off", selected.roundOff],
              ]
                .filter(([, v]) => num(v) !== 0)
                .map(([l, v]) => (
                  <div key={l} style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                    <span>{l}</span>
                    <span className="tabular">{formatCurrency(v)}</span>
                  </div>
                ))}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 600, borderTop: "1px solid var(--border)", paddingTop: 6 }}>
                <span>Total</span>
                <span className="tabular" style={{ color: "var(--accent-dark)" }}>
                  {formatCurrency(selected.totalAmount)}
                </span>
              </div>
              <p style={{ fontSize: 11.5, color: "var(--text-muted)", fontStyle: "italic", marginTop: -2, marginBottom: 4 }}>
                {amountToWords(selected.totalAmount)}
              </p>
              {(selected.payments || []).map((p, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: "var(--text-muted)" }}>
                  <span>
                    {PAYMENT_LABELS[p.method] || p.method}
                    {p.settlement ? " (collected later)" : ""}
                  </span>
                  <span className="tabular">{formatCurrency(p.amount)}</span>
                </div>
              ))}
              {num(selected.dueAmount) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--danger)", fontWeight: 600 }}>
                  <span>Balance due</span>
                  <span className="tabular">{formatCurrency(selected.dueAmount)}</span>
                </div>
              )}
              {num(selected.returnedAmount) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--accent-dark)" }}>
                  <span>Returned</span>
                  <span className="tabular">−{formatCurrency(selected.returnedAmount)}</span>
                </div>
              )}
            </div>
            {selected.returns?.length > 0 && (
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {selected.returns.map((r) => (
                  <p key={r.id}>
                    ↩ {r.returnNumber} · {formatDateTime(r.createdAt)} · {formatCurrency(r.totalAmount)} ({r.refundMethod.replace("_", " ")}) {r.reason ? `— ${r.reason}` : ""}
                  </p>
                ))}
              </div>
            )}
            {selected.notes && <p style={{ fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "pre-line" }}>{selected.notes}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn-ghost" onClick={() => printReceipt(selected, settings) || toast.error("Allow pop-ups to print")}>
                <Printer size={13} /> Print receipt
              </button>
              <button className="btn-ghost" onClick={() => openInvoice(selected.id).catch((e) => toast.error(getErrorMessage(e)))}>
                <FileText size={13} /> PDF
              </button>
              <button className="btn-ghost" onClick={() => openInvoice(selected.id, "a4").catch((e) => toast.error(getErrorMessage(e)))}>
                <FileText size={13} /> A4 invoice
              </button>
              {["completed", "partially_returned"].includes(selected.status) && canCancel && (
                <button className="btn-ghost" onClick={() => setReturnOpen(true)}>
                  <RotateCcw size={13} /> Return items
                </button>
              )}
              {selected.status === "completed" && canCancel && (
                <button className="btn-danger" onClick={() => setCancelOpen(true)}>
                  <XCircle size={13} /> Cancel bill
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel bill" maxWidth={400}>
        <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginBottom: 12 }}>
          Cancel <b>{selected?.billNumber}</b>? Stock will be restored and customer dues/points reversed.
        </p>
        <FormField label="Reason">
          <input className="input-field" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Wrong billing" autoFocus />
        </FormField>
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setCancelOpen(false)}>
            Back
          </button>
          <button className="btn-danger" style={{ flex: 1, justifyContent: "center" }} onClick={handleCancel} disabled={busy}>
            {busy ? <Spinner size={13} color="var(--danger)" /> : <XCircle size={13} />} Cancel bill
          </button>
        </div>
      </Modal>

      <ReturnModal
        bill={returnOpen ? selected : null}
        onClose={() => setReturnOpen(false)}
        onDone={(updated) => {
          setReturnOpen(false);
          setSelected(updated);
          load(page, queryFilters);
        }}
      />
    </Page>
  );
}

function ReturnModal({ bill, onClose, onDone }) {
  const [qty, setQty] = useState({});
  const [restock, setRestock] = useState({});
  const [refundMethod, setRefundMethod] = useState("cash");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const clientRef = useRef(newClientRef());

  useEffect(() => {
    setQty({});
    setRestock({});
    setReason("");
    setRefundMethod(bill && num(bill.dueAmount) > 0 ? "adjust_due" : "cash");
    clientRef.current = newClientRef();
  }, [bill]);

  if (!bill) return null;
  const items = bill.items || [];
  const refund = items.reduce((a, it) => a + (num(it.totalPrice) / num(it.quantity, 1)) * num(qty[it.id]), 0);

  const submit = async () => {
    const list = items.filter((it) => num(qty[it.id]) > 0).map((it) => ({ billItemId: it.id, quantity: num(qty[it.id]), restock: restock[it.id] !== false }));
    if (!list.length) return toast.error("Enter quantity to return");
    setBusy(true);
    try {
      const r = await billAPI.returnItems(bill.id, { clientRef: clientRef.current, items: list, refundMethod, reason });
      if (r.data.duplicate) toast("This return was already saved — showing the original return", { icon: "ℹ️" });
      else toast.success(r.data.message);
      onDone(r.data.data.bill);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Return — ${bill.billNumber}`} maxWidth={600}>
      <Table minWidth={480}>
        <thead>
          <tr>
            <Th>Item</Th>
            <Th align="right">Can return</Th>
            <Th align="right">Return qty</Th>
            <Th align="center">Back to stock</Th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const avail = Math.round((num(it.quantity) - num(it.returnedQty)) * 1000) / 1000;
            return (
              <tr key={it.id}>
                <Td primary>{it.productName}</Td>
                <Td label="Can return" align="right" mono>
                  {formatQty(avail, it.unit)}
                </Td>
                <Td label="Return qty" align="right">
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    disabled={avail <= 0}
                    className="input-field"
                    style={{ width: 90, padding: "5px 8px" }}
                    value={qty[it.id] || ""}
                    onKeyDown={blockNonNumericKeys(true)}
                    onChange={(e) => {
                      const v = numericOnly(e.target.value, true);
                      setQty({ ...qty, [it.id]: v === "" || v.endsWith(".") ? v : String(Math.min(avail, num(v))) });
                    }}
                  />
                </Td>
                <Td label="Back to stock" align="center">
                  <input type="checkbox" checked={restock[it.id] !== false} onChange={(e) => setRestock({ ...restock, [it.id]: e.target.checked })} style={{ accentColor: "var(--accent)" }} />
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <div className="form-grid" style={{ gap: 12, marginTop: 14 }}>
        <FormField label="Refund as">
          <select className="input-field" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            {bill.customerId && <option value="adjust_due">Reduce customer due</option>}
            {bill.customerId && <option value="store_credit">Store credit (advance)</option>}
          </select>
        </FormField>
        <FormField label="Reason">
          <input className="input-field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Damaged / expired / changed mind" />
        </FormField>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 10 }}>
        <p style={{ fontSize: 15, fontWeight: 600 }}>
          Refund: <span style={{ color: "var(--accent-dark)" }}>{formatCurrency(refund)}</span>
        </p>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn-ghost" onClick={onClose}>
            Back
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy || refund <= 0}>
            {busy ? <Spinner size={13} color="var(--bg)" /> : <RotateCcw size={13} />} Save return
          </button>
        </div>
      </div>
    </Modal>
  );
}
