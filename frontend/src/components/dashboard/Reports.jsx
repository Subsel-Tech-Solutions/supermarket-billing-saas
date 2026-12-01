// src/components/dashboard/Reports.jsx — business reports with date range + CSV export
import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom";
import {
  BarChart3,
  Package,
  Layers,
  Percent,
  TrendingUp,
  Users,
  Clock,
  Download,
  IndianRupee,
  ShoppingBag,
  Receipt,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  X,
  Check,
  Calendar,
  SlidersHorizontal,
  Wallet,
  RotateCcw,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { reportAPI } from "../../services/api";
import { formatCurrency, formatQty, formatDate, getErrorMessage, downloadCSV, ymd, PAYMENT_LABELS, currencySymbol } from "../../utils/helpers";
import { Page, Tabs, StatCard, PageLoader, Table, Th, Td, MiniStat, EmptyState, Pill } from "../shared/UI";
import { useAuth } from "../../context/AuthContext";

const PIE = ["var(--accent)", "#3a7a5a", "#3a5a7a", "#8a5cc2", "#b06a5a", "#7a7a3a", "#5a7a7a"];

const presets = () => {
  const t = new Date();
  const d = (y, m, day) => ymd(new Date(y, m, day));
  const Y = t.getFullYear();
  const M = t.getMonth();
  const monday = new Date(t);
  monday.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  const fyStart = M >= 3 ? new Date(Y, 3, 1) : new Date(Y - 1, 3, 1);
  const yest = new Date(t);
  yest.setDate(t.getDate() - 1);
  return [
    ["today", "Today", ymd(t), ymd(t)],
    ["yesterday", "Yesterday", ymd(yest), ymd(yest)],
    ["week", "This week", ymd(monday), ymd(t)],
    ["month", "This month", d(Y, M, 1), ymd(t)],
    ["lastMonth", "Last month", d(Y, M - 1, 1), d(Y, M, 0)],
    ["fy", "This FY", ymd(fyStart), ymd(t)],
  ];
};

const ChartTip = ({ active, payload, label }) =>
  active && payload?.length ? (
    <div className="card" style={{ padding: "8px 12px", fontSize: 12.5 }}>
      <p style={{ color: "var(--text-muted)" }}>{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ fontWeight: 600 }}>
          {p.name}: {formatCurrency(p.value)}
        </p>
      ))}
    </div>
  ) : null;

export default function Reports() {
  const { can } = useAuth();
  const [tab, setTab] = useState("sales");
  const [preset, setPreset] = useState("month");
  const [range, setRange] = useState(() => {
    const p = presets().find((x) => x[0] === "month");
    return { startDate: p[2], endDate: p[3] };
  });
  // data is stored together with the tab it belongs to, so a tab switch never renders stale data
  const [result, setResult] = useState({ tab: null, data: null });
  const data = result.tab === tab ? result.data : null;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [expiryDays, setExpiryDays] = useState(30);
  const [tabMenuOpen, setTabMenuOpen] = useState(false);
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [draftPreset, setDraftPreset] = useState("month");
  const [draftRange, setDraftRange] = useState(() => {
    const p = presets().find((x) => x[0] === "month");
    return { startDate: p[2], endDate: p[3] };
  });

  useEffect(() => {
    if (!tabMenuOpen && !dateFilterOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setTabMenuOpen(false);
        setDateFilterOpen(false);
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [tabMenuOpen, dateFilterOpen]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const p = { ...range };
      const fetchers = {
        sales: () => reportAPI.getSales(p),
        products: () => reportAPI.getTopProducts({ ...p, limit: 100 }),
        categories: () => reportAPI.getCategories(p),
        gst: () => reportAPI.getGst(p),
        profit: () => reportAPI.getProfit(p),
        staff: () => reportAPI.getStaff(p),
        stock: () => reportAPI.getStockReport(p),
        expiry: () => reportAPI.getExpiry({ days: expiryDays }),
        audit: () => reportAPI.getAuditLogs({ ...p, limit: 100 }),
      };
      const r = await fetchers[tab]();
      setResult({ tab, data: r.data.data });
    } catch (e) {
      setLoadError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [tab, range, expiryDays]);

  useEffect(() => {
    load();
  }, [load]);

  const tabs = [
    { value: "sales", label: "Sales", desc: "Revenue, orders & margin analysis", icon: BarChart3 },
    { value: "products", label: "Products", desc: "Top performers & slow-moving items", icon: Package },
    { value: "categories", label: "Categories", desc: "Department & category breakdown", icon: Layers },
    { value: "gst", label: "GST", desc: "GSTR-1, tax slabs & filings", icon: Percent },
    ...(can("owner") ? [{ value: "profit", label: "Profit & Loss", desc: "Net margins & operating costs", icon: TrendingUp }] : []),
    { value: "staff", label: "Staff", desc: "Cashier performance & shift totals", icon: Users },
    { value: "stock", label: "Stock movement", desc: "Inward, outward & adjustments", icon: Package },
    { value: "expiry", label: "Expiry", desc: "Batches near expiry & write-offs", icon: Clock },
    { value: "audit", label: "Audit Trail", desc: "Cash drawer opens, edits & voids", icon: ShieldCheck },
  ];
  const activeTab = tabs.find((t) => t.value === tab) || tabs[0];
  const ActiveTabIcon = activeTab.icon;
  const activePresetLabel = presets().find((x) => x[0] === preset)?.[1] || "Custom";

  const openDateFilter = () => {
    setDraftPreset(preset);
    setDraftRange(range);
    setDateFilterOpen(true);
  };

  const applyDateFilter = () => {
    setPreset(draftPreset);
    setRange(draftRange);
    setDateFilterOpen(false);
  };

  const resetDateFilter = () => {
    const def = presets().find((x) => x[0] === "month");
    const nextRange = { startDate: def[2], endDate: def[3] };
    setDraftPreset("month");
    setDraftRange(nextRange);
    setPreset("month");
    setRange(nextRange);
    setDateFilterOpen(false);
  };

  const exportCSV = () => {
    if (!data) return;
    const ownerView = can("owner");
    const name = `${tab}_${range.startDate}_to_${range.endDate}.csv`;
    if (tab === "sales") downloadCSV(name, [["Date", "Bills", "Revenue", "Tax", "Discount"], ...data.daily.map((d) => [d.date, d.bills, d.revenue, d.tax, d.discount])]);
    if (tab === "products")
      downloadCSV(
        name,
        ownerView
          ? [["Product", "Qty sold", "Revenue", "Profit", "Bills"], ...data.topProducts.map((p) => [p.productName, p.totalSold, p.totalRevenue, p.profit, p.orderCount])]
          : [["Product", "Qty sold", "Revenue", "Bills"], ...data.topProducts.map((p) => [p.productName, p.totalSold, p.totalRevenue, p.orderCount])],
      );
    if (tab === "categories")
      downloadCSV(
        name,
        ownerView
          ? [["Category", "Qty", "Revenue", "Profit"], ...data.categories.map((c) => [c.category, c.qty, c.revenue, c.profit])]
          : [["Category", "Qty", "Revenue"], ...data.categories.map((c) => [c.category, c.qty, c.revenue])],
      );
    if (tab === "gst")
      downloadCSV(name, [
        ["GST %", "Supply", "Taxable", "CGST", "SGST", "IGST", "Total tax", "Invoice value"],
        ...data.slabs.map((s) => [s.rate, s.interState ? "Inter-state" : "Intra-state", s.taxable, s.cgst, s.sgst, s.igst, s.tax, s.total]),
        ["", "Total", data.totals.taxable, data.totals.cgst, data.totals.sgst, data.totals.igst, data.totals.outputTax, ""],
        [],
        ["HSN", "GST %", "Qty", "Taxable", "Tax"],
        ...data.hsn.map((h) => [h.hsn, h.rate, h.qty, h.taxable, h.tax]),
      ]);
    if (tab === "profit" && ownerView) downloadCSV(name, [["Date", "Revenue", "Tax", "Cost", "Gross profit"], ...data.daily.map((d) => [d.date, d.revenue, d.tax, d.cost, d.profit])]);
    if (tab === "staff") downloadCSV(name, [["Cashier", "Bills", "Revenue", "Discount", "Cancelled"], ...data.staff.map((s) => [s.cashier, s.bills, s.revenue, s.discount, s.cancelled])]);
    if (tab === "stock")
      downloadCSV(
        name,
        ownerView
          ? [
              ["Product", "Barcode", "Category", "Opening", "Inward", "Sold", "Adjustment", "Closing", "Cost", "Stock value"],
              ...data.map((r) => [r.name, r.barcode, r.category, r.openingStock, r.inward, r.soldQty, r.adjustment, r.closingStock, r.costPrice, r.stockValue]),
            ]
          : [
              ["Product", "Barcode", "Category", "Opening", "Inward", "Sold", "Adjustment", "Closing"],
              ...data.map((r) => [r.name, r.barcode, r.category, r.openingStock, r.inward, r.soldQty, r.adjustment, r.closingStock]),
            ],
      );
    if (tab === "expiry")
      downloadCSV(name, [["Product", "Barcode", "Batch", "Expiry", "Qty"], ...[...data.expired, ...data.expiring].map((p) => [p.name, p.barcode, p.batchNo, p.expiryDate, p.quantity])]);
    if (tab === "audit")
      downloadCSV(name, [
        ["Date", "Action", "Entity", "ID", "User", "Role", "Details / Diff"],
        ...(data.logs || []).map((l) => [
          formatDate(l.createdAt),
          l.action,
          l.entityType,
          l.entityId || "",
          l.username || "",
          l.userRole || "",
          JSON.stringify(l.diff && Object.keys(l.diff).length ? l.diff : l.details || {}),
        ]),
      ]);
  };

  return (
    <Page maxWidth={1320}>
      {/* Page Header & Export CSV */}
      <div className="flex items-end justify-between gap-3 pt-1 mb-4" style={{ fontVariantNumeric: "tabular-nums" }}>
        <div className="flex flex-col min-w-0 flex-1">
          <h1
            className="text-[28px] leading-[34px] font-semibold tracking-[-0.01em] text-[#2a2118]"
            style={{ fontFamily: "inherit" }}
          >
            Reports
          </h1>
          <div className="flex items-center gap-1.5 mt-1 text-[#4d453f] min-w-0">
            <Calendar size={14} className="text-[#785a00] shrink-0" />
            <span className="text-[12.5px] font-medium tracking-tight truncate">
              {tab === "expiry" ? "Products nearing expiry" : `${formatDate(range.startDate)} – ${formatDate(range.endDate)}`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={exportCSV}
          disabled={!data}
          aria-label="Export reports as CSV"
          className="h-11 px-3.5 rounded-xl flex items-center gap-1.5 bg-[#fffdf9] text-[#2a2118] border border-[#d0c4bc]/40 shadow-sm text-[12px] font-semibold tracking-wide shrink-0 cursor-pointer active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Download size={16} className="text-[#785a00] shrink-0" />
          <span style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>Export CSV</span>
        </button>
      </div>

      {/* Mobile & Tablet (<1024px): Dark Espresso Menu Dropdown Button */}
      <div className="lg:hidden mb-3.5">
        <button
          type="button"
          onClick={() => setTabMenuOpen(true)}
          aria-label="Open report menu"
          aria-expanded={tabMenuOpen}
          className="w-full bg-[#1c140d] text-white rounded-2xl p-3.5 flex items-center justify-between gap-3 cursor-pointer border-0 active:scale-[0.99] transition shadow-md text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#ebc163] shrink-0">
              <ActiveTabIcon size={20} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[15px] font-bold text-white tracking-tight leading-snug truncate">
                {`${activeTab.label} Report`}
              </span>
              <span className="text-[12px] text-[#d1c7bd] leading-tight truncate">
                Tap to switch report view
              </span>
            </div>
          </div>
          <ChevronDown size={22} className="text-[#d1c7bd] shrink-0" />
        </button>
      </div>

      {/* Desktop (>=1024px): Full-width horizontal tabs */}
      <div className="hidden lg:block mb-4">
        <Tabs tabs={tabs} value={tab} onChange={setTab} style={{ marginBottom: 0 }} />
      </div>

      {/* All Reports Bottom Sheet Drawer (Portaled above bottom nav) */}
      {tabMenuOpen &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
            <div
              className="absolute inset-0 bg-[#2a2118]/40 backdrop-blur-sm transition-opacity"
              onClick={() => setTabMenuOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="All Reports"
              className="relative z-10 w-full max-w-md mx-auto rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden"
              style={{
                background: "#fffdf9",
                paddingBottom: "env(safe-area-inset-bottom, 0px)",
              }}
            >
              <div className="w-full flex items-center justify-center pt-3 pb-1 md:hidden">
                <div className="w-10 h-1 rounded-full bg-[#d0c4bc]/60" />
              </div>

              <div className="flex items-center justify-between px-5 py-3 border-b border-[#d0c4bc]/30 shrink-0">
                <div className="flex items-center gap-2">
                  <BarChart3 size={20} className="text-[#785a00] shrink-0" />
                  <h2 className="text-[17px] font-bold text-[#2a2118]" style={{ fontFamily: "inherit" }}>
                    All Reports
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close report menu"
                  onClick={() => setTabMenuOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#f7f3ed] flex items-center justify-center text-[#4d453f] hover:text-[#1c1c18] border-0 cursor-pointer transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="overflow-y-auto px-4 py-2.5 space-y-1">
                {tabs.map((t) => {
                  const selected = tab === t.value;
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => {
                        setTab(t.value);
                        setTabMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 p-3 rounded-xl border-0 cursor-pointer transition-colors text-left ${
                        selected ? "bg-[#ffdf9c]/40 text-[#5b4300]" : "bg-transparent hover:bg-[#f7f3ed] text-[#1c1c18]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            selected ? "bg-[#2a2118] text-[#ffdf9c]" : "bg-[#ebe8e2] text-[#4d453f]"
                          }`}
                        >
                          <Icon size={17} />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span
                            className={`text-[14px] text-[#2a2118] leading-snug truncate ${
                              selected ? "font-bold" : "font-semibold"
                            }`}
                          >
                            {t.label}
                          </span>
                          <span className="text-[11px] text-[#7f756e] leading-tight truncate">{t.desc}</span>
                        </div>
                      </div>
                      {selected ? (
                        <Check size={18} strokeWidth={2.5} className="text-[#785a00] shrink-0" />
                      ) : (
                        <ChevronRight size={18} className="text-[#7f756e] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Date Filter Bar or Expiry Selector */}
      {tab !== "expiry" ? (
        <>
          {/* Mobile & Tablet (<1024px): Sleek Compact Date Filter Trigger Bar */}
          <div className="lg:hidden w-full flex items-center justify-between gap-2.5 bg-[#fffdf9] rounded-2xl p-2.5 px-3.5 shadow-sm border border-[#d0c4bc]/30 mb-3.5">
            <button
              type="button"
              onClick={openDateFilter}
              className="flex-1 flex items-center gap-2.5 text-left min-w-0 min-h-[44px] bg-transparent border-0 p-0 cursor-pointer active:scale-[0.99] transition-transform"
            >
              <div className="w-9 h-9 rounded-xl bg-[#ffdf9c]/40 flex items-center justify-center text-[#5b4300] shrink-0">
                <Calendar size={18} />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-[#2a2118] leading-snug truncate">
                    {activePresetLabel}
                  </span>
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#ffdf9c] text-[#5b4300] shrink-0"
                    style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                  >
                    Active
                  </span>
                </div>
                <span className="text-[11.5px] text-[#7f756e] font-medium tracking-tight truncate">
                  {formatDate(range.startDate)} – {formatDate(range.endDate)}
                </span>
              </div>
            </button>
            <button
              type="button"
              aria-label="Open date filter dialog"
              aria-expanded={dateFilterOpen}
              onClick={openDateFilter}
              className="h-10 px-3 rounded-xl bg-[#f7f3ed] hover:bg-[#ebe8e2] text-[#2a2118] flex items-center gap-1.5 border border-[#d0c4bc]/30 cursor-pointer active:scale-95 transition shrink-0"
            >
              <SlidersHorizontal size={16} className="text-[#785a00] shrink-0" />
              <span className="text-[12px] font-semibold" style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>
                Filter
              </span>
            </button>
          </div>

          {/* Desktop (>=1024px): Inline presets + custom dates + popup filter button */}
          <div className="hidden lg:flex items-center justify-between gap-2.5 flex-wrap bg-[#fffdf9] rounded-2xl px-4 py-3 shadow-sm border border-[#d0c4bc]/30 mb-4">
            <div className="flex items-center gap-2 flex-wrap">
              {presets().map(([k, label, s, e]) => (
                <button
                  key={k}
                  type="button"
                  className={preset === k ? "btn-primary" : "btn-ghost"}
                  style={{ padding: "6px 12px" }}
                  onClick={() => {
                    setPreset(k);
                    setRange({ startDate: s, endDate: e });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <div className="filter-date-range">
                <input
                  type="date"
                  className="input-field filter-control"
                  value={range.startDate}
                  onChange={(e) => (setPreset(""), setRange({ ...range, startDate: e.target.value }))}
                />
                <span style={{ color: "var(--text-muted)" }}>to</span>
                <input
                  type="date"
                  className="input-field filter-control"
                  value={range.endDate}
                  onChange={(e) => (setPreset(""), setRange({ ...range, endDate: e.target.value }))}
                />
              </div>
              <button
                type="button"
                aria-label="Open date filter dialog"
                onClick={openDateFilter}
                className="h-9 px-3 rounded-xl bg-[#f7f3ed] hover:bg-[#ebe8e2] text-[#2a2118] flex items-center gap-1.5 border border-[#d0c4bc]/30 cursor-pointer text-[12px] font-semibold shrink-0"
              >
                <SlidersHorizontal size={14} className="text-[#785a00]" />
                <span>Filter</span>
              </button>
            </div>
          </div>

          {/* Date Filter Bottom Sheet Modal Dialog */}
          {dateFilterOpen &&
            ReactDOM.createPortal(
              <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
                <div
                  className="absolute inset-0 bg-[#2a2118]/40 backdrop-blur-sm transition-opacity"
                  onClick={() => setDateFilterOpen(false)}
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Filter Date Range"
                  className="relative z-10 w-full max-w-md mx-auto rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden"
                  style={{ background: "#fffdf9" }}
                >
                  <div className="w-full flex items-center justify-center pt-3 pb-1 md:hidden">
                    <div className="w-10 h-1 rounded-full bg-[#d0c4bc]/60" />
                  </div>

                  <div className="flex items-center justify-between px-5 py-3 border-b border-[#d0c4bc]/30 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#ffdf9c]/40 flex items-center justify-center text-[#5b4300] shrink-0">
                        <SlidersHorizontal size={17} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[16.5px] font-bold text-[#2a2118] leading-tight truncate" style={{ fontFamily: "inherit" }}>
                          Filter Date Range
                        </h3>
                        <span className="text-[11px] text-[#7f756e] leading-none block truncate">
                          Select preset or customize duration
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close date filters"
                      onClick={() => setDateFilterOpen(false)}
                      className="w-8 h-8 rounded-full bg-[#f7f3ed] flex items-center justify-center text-[#4d453f] hover:text-[#1c1c18] border-0 cursor-pointer shrink-0 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="overflow-y-auto px-5 py-4 space-y-4" style={{ fontVariantNumeric: "tabular-nums" }}>
                    <div className="space-y-2">
                      <span className="text-[11px] uppercase tracking-wider text-[#7f756e] font-bold block">
                        Quick Presets
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {presets().map(([k, label, s, e]) => {
                          const selected = draftPreset === k;
                          return (
                            <button
                              key={k}
                              type="button"
                              onClick={() => {
                                setDraftPreset(k);
                                setDraftRange({ startDate: s, endDate: e });
                              }}
                              className={`px-3 py-1.5 rounded-full text-[11.5px] border-0 cursor-pointer active:scale-95 transition-transform flex items-center gap-1 ${
                                selected
                                  ? "bg-[#2a2118] text-[#fffdf9] font-bold shadow-sm"
                                  : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                              }`}
                            >
                              {selected && <Check size={13} className="text-[#ffdf9c]" strokeWidth={2.5} />}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setDraftPreset("")}
                          className={`px-3 py-1.5 rounded-full text-[11.5px] border-0 cursor-pointer active:scale-95 transition-transform flex items-center gap-1 ${
                            draftPreset === ""
                              ? "bg-[#2a2118] text-[#fffdf9] font-bold shadow-sm"
                              : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                          }`}
                        >
                          {draftPreset === "" && <Check size={13} className="text-[#ffdf9c]" strokeWidth={2.5} />}
                          <span>Custom</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-[11px] uppercase tracking-wider text-[#7f756e] font-bold block">
                        Custom Range
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="flex flex-col gap-1 min-w-0">
                          <label className="text-[10.5px] text-[#7f756e] uppercase font-semibold">From Date</label>
                          <input
                            type="date"
                            className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                            value={draftRange.startDate}
                            onChange={(e) => {
                              setDraftPreset("");
                              setDraftRange((prev) => ({ ...prev, startDate: e.target.value }));
                            }}
                          />
                        </div>
                        <div className="flex flex-col gap-1 min-w-0">
                          <label className="text-[10.5px] text-[#7f756e] uppercase font-semibold">To Date</label>
                          <input
                            type="date"
                            className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                            value={draftRange.endDate}
                            onChange={(e) => {
                              setDraftPreset("");
                              setDraftRange((prev) => ({ ...prev, endDate: e.target.value }));
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-3 px-5 py-3 border-t border-[#d0c4bc]/30 bg-[#f7f3ed]/50 shrink-0"
                    style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
                  >
                    <button
                      type="button"
                      onClick={resetDateFilter}
                      className="h-11 px-4 rounded-xl bg-[#ebe8e2] text-[#2a2118] text-[13px] font-semibold border-0 cursor-pointer flex items-center gap-1.5 active:scale-95 transition"
                    >
                      <RotateCcw size={15} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      onClick={applyDateFilter}
                      className="flex-1 h-11 px-4 rounded-xl bg-[#1c140d] text-white text-[13px] font-bold shadow-md border-0 cursor-pointer active:scale-95 transition flex items-center justify-center gap-1.5"
                    >
                      <Check size={17} className="text-[#ebc163]" strokeWidth={2.5} />
                      <span>Apply Filter</span>
                    </button>
                  </div>
                </div>
              </div>,
              document.body,
            )}
        </>
      ) : (
        <div className="bg-[#fffdf9] rounded-2xl px-4 py-3 shadow-sm border border-[#d0c4bc]/30 mb-4 flex items-center gap-2 flex-wrap text-[13px] text-[#4d453f]">
          <span>Show products expiring within</span>
          {[7, 15, 30, 60, 90].map((d) => (
            <button
              key={d}
              type="button"
              className={expiryDays === d ? "btn-primary" : "btn-ghost"}
              style={{ padding: "6px 12px" }}
              onClick={() => setExpiryDays(d)}
            >
              {d} days
            </button>
          ))}
        </div>
      )}

      {loading && !data ? (
        <PageLoader />
      ) : data ? (
        <>
          {loading && <p role="status" style={{ marginBottom: 10, color: "var(--text-muted)", fontSize: 12 }}>Refreshing report…</p>}
          {loadError && (
            <div role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 14px", marginBottom: 16, borderRadius: 8, background: "var(--warning-light, rgba(217, 148, 48, 0.12))", color: "var(--text-secondary)", fontSize: 13 }}>
              <span>Could not refresh report: {loadError}</span>
              <button className="btn-ghost" onClick={load}>Try again</button>
            </div>
          )}
          <ReportBody tab={tab} data={data} canSeeProfit={can("owner")} />
        </>
      ) : loadError ? (
        <EmptyState
          icon={BarChart3}
          title="Could not load report"
          description={loadError}
          action={<button className="btn-primary" onClick={load}>Try again</button>}
        />
      ) : result.tab !== tab ? (
        <PageLoader />
      ) : (
        <EmptyState icon={BarChart3} title="No data" />
      )}
    </Page>
  );
}

function ReportBody({ tab, data, canSeeProfit }) {
  const sym = currencySymbol();
  if (tab === "sales") {
    const s = data.summary || {};
    const dailyRows = data.daily || [];
    const paymentRows = data.payments || [];
    const hourlyRows = data.hourly || [];
    const peakDay = dailyRows.reduce(
      (best, d) => ((Number(d.revenue) || 0) > (Number(best?.revenue) || -1) ? d : best),
      null,
    );
    const paymentTotal = paymentRows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const paymentTxns = paymentRows.reduce((sum, p) => sum + (Number(p.count) || 0), 0) || s.totalBills || 0;
    const paymentPalette = ["#c89528", "#10b981", "#3b82f6", ...PIE];
    const fmtHour = (hr) => `${hr % 12 || 12}${hr < 12 ? "am" : "pm"}`;
    const peakHour = hourlyRows.reduce(
      (best, h) => ((Number(h.revenue) || 0) > (Number(best?.revenue) || -1) ? h : best),
      null,
    );

    return (
      <>
        <div className="grid-stats" style={{ marginBottom: 12 }}>
          <StatCard icon={IndianRupee} label="Net sales" value={formatCurrency(s.totalRevenue)} sub={`${s.totalBills} bills`} />
          <StatCard icon={Receipt} label="Average bill" value={formatCurrency(s.averageBillValue)} sub={`${formatQty(s.totalItems)} items sold`} accentColor="#3a5a7a" />
          <StatCard icon={Percent} label="Tax collected" value={formatCurrency(s.totalTax)} sub={`Discounts ${formatCurrency(s.totalDiscount)}`} accentColor="#7a5a3a" />
          {s.grossProfit !== undefined && <StatCard icon={TrendingUp} label="Gross profit" value={formatCurrency(s.grossProfit)} sub={`Cost ${formatCurrency(s.costOfGoods)}`} accentColor="#3a7a5a" />}
        </div>

        {/* Secondary 3-Column Stat Strip */}
        <div className="grid grid-cols-3 gap-2 mb-3.5" style={{ fontVariantNumeric: "tabular-nums" }}>
          <div className="bg-[#fffdf9] rounded-xl p-2.5 shadow-sm border border-[#d0c4bc]/25 flex flex-col justify-between min-w-0">
            <span className="text-[10.5px] font-bold text-[#7f756e] leading-tight truncate">Credit given</span>
            <div className="mt-2 min-w-0">
              <span
                className="text-[13px] sm:text-[15px] text-[#ba1a1a] font-bold tracking-tight block truncate tabular"
                style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
              >
                {formatCurrency(s.totalDue)}
              </span>
              <span className="block text-[9.5px] font-bold text-[#ba1a1a]/80 uppercase tracking-wider mt-0.5">
                Due
              </span>
            </div>
          </div>

          <div className="bg-[#fffdf9] rounded-xl p-2.5 shadow-sm border border-[#d0c4bc]/25 flex flex-col justify-between min-w-0">
            <span className="text-[10.5px] font-bold text-[#7f756e] leading-tight truncate">Dues collected</span>
            <div className="mt-2 min-w-0">
              <span
                className="text-[13px] sm:text-[15px] text-[#15803d] font-bold tracking-tight block truncate tabular"
                style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
              >
                {formatCurrency(s.duesCollected)}
              </span>
              <span className="block text-[9.5px] font-bold text-[#15803d]/80 uppercase tracking-wider mt-0.5">
                Recovered
              </span>
            </div>
          </div>

          <div className="bg-[#fffdf9] rounded-xl p-2.5 shadow-sm border border-[#d0c4bc]/25 flex flex-col justify-between min-w-0">
            <span className="text-[10.5px] font-bold text-[#7f756e] leading-tight truncate">Returns</span>
            <div className="mt-2 min-w-0">
              <span
                className="text-[13px] sm:text-[15px] text-[#2a2118] font-bold tracking-tight block truncate tabular"
                style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
              >
                {formatCurrency(s.totalReturns)}
              </span>
              <span className="block text-[9.5px] font-bold text-[#7f756e] uppercase tracking-wider mt-0.5">
                Refunded
              </span>
            </div>
          </div>
        </div>

        {/* Daily Sales & Payment Methods */}
        <div className="grid-main-side" style={{ marginBottom: 14 }}>
          <div className="bg-[#fffdf9] rounded-2xl p-4 shadow-sm border border-[#d0c4bc]/25 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#ebe8e2] flex items-center justify-center text-[#785a00] shrink-0">
                  <BarChart3 size={16} />
                </div>
                <h2 className="text-[15px] font-bold text-[#2a2118] truncate" style={{ fontFamily: "inherit" }}>
                  Daily sales
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-[#7f756e] shrink-0" style={{ whiteSpace: "nowrap" }}>
                Hourly / Daily
              </span>
            </div>

            {dailyRows.length ? (
              <div className="w-full pt-1 pb-1 flex flex-col gap-2.5">
                {peakDay && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#4d453f] font-medium bg-[#f7f3ed]/80 py-1.5 px-2.5 rounded-lg border border-[#d0c4bc]/30">
                    <span className="truncate">
                      Peak Day:{" "}
                      <strong className="text-[#2a2118] font-bold tabular">
                        {peakDay.date.slice(5)} ({formatCurrency(peakDay.revenue)})
                      </strong>
                    </span>
                    <span className="text-[#7f756e] shrink-0 tabular" style={{ whiteSpace: "nowrap" }}>
                      {s.totalBills} Total Orders
                    </span>
                  </div>
                )}
                <ResponsiveContainer width="100%" height={225}>
                  <BarChart data={dailyRows.map((d) => ({ ...d, label: d.date.slice(5) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6e2dc" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#7f756e", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: "#7f756e", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${sym}${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                    />
                    <Tooltip content={<ChartTip />} cursor={{ fill: "var(--bg-sunken)" }} />
                    <Bar dataKey="revenue" name="Sales" radius={[4, 4, 0, 0]}>
                      {dailyRows.map((d) => (
                        <Cell key={d.date} fill={peakDay && d.date === peakDay.date ? "#785a00" : "#c5b3a0"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p style={{ color: "var(--text-muted)", fontSize: 13, padding: 30, textAlign: "center" }}>
                No sales in this period
              </p>
            )}
          </div>

          <div className="bg-[#fffdf9] rounded-2xl p-4 shadow-sm border border-[#d0c4bc]/25 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#ebe8e2] flex items-center justify-center text-[#785a00] shrink-0">
                  <Wallet size={16} />
                </div>
                <h2 className="text-[15px] font-bold text-[#2a2118] truncate" style={{ fontFamily: "inherit" }}>
                  Payment methods
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-[#7f756e] shrink-0" style={{ whiteSpace: "nowrap" }}>
                Cash, UPI, Card
              </span>
            </div>

            {paymentRows.length ? (
              <div className="w-full flex flex-col gap-3 py-1">
                <div className="relative w-full h-[170px] flex items-center justify-center">
                  <ResponsiveContainer width="100%" height={170}>
                    <PieChart>
                      <Pie
                        data={paymentRows}
                        dataKey="amount"
                        nameKey="method"
                        innerRadius={48}
                        outerRadius={68}
                        paddingAngle={2}
                        strokeWidth={0}
                      >
                        {paymentRows.map((p, i) => (
                          <Cell key={p.method} fill={paymentPalette[i % paymentPalette.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                    <span className="text-[10px] uppercase font-bold text-[#7f756e] tracking-wider leading-tight">
                      Total
                    </span>
                    <span className="text-[13.5px] font-bold text-[#2a2118] leading-tight tabular max-w-[92px] truncate">
                      {formatCurrency(paymentTotal)}
                    </span>
                    <span className="text-[10px] text-[#7f756e] font-medium leading-tight">
                      {paymentTxns} txns
                    </span>
                  </div>
                </div>

                <div className="flex flex-col divide-y divide-[#d0c4bc]/30 border-t border-[#d0c4bc]/30 pt-1">
                  {paymentRows.map((p, i) => {
                    const share = paymentTotal > 0 ? (((Number(p.amount) || 0) / paymentTotal) * 100).toFixed(1) : "0.0";
                    const dotColor = paymentPalette[i % paymentPalette.length];
                    return (
                      <div key={p.method} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dotColor }} />
                          <span className="font-medium text-[#1c1c18] truncate">
                            {PAYMENT_LABELS[p.method] || p.method}
                          </span>
                          <span className="text-[10.5px] text-[#7f756e] shrink-0" style={{ whiteSpace: "nowrap" }}>
                            ({share}%)
                          </span>
                        </div>
                        <span
                          className="font-semibold text-[#2a2118] font-mono tabular shrink-0"
                          style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                        >
                          {formatCurrency(p.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p style={{ color: "var(--text-muted)", fontSize: 13 }}>—</p>
            )}
          </div>
        </div>

        {/* Busy Hours Card */}
        {hourlyRows.length > 0 && (
          <div className="bg-[#fffdf9] rounded-2xl p-4 shadow-sm border border-[#d0c4bc]/25 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#ebe8e2] flex items-center justify-center text-[#785a00] shrink-0">
                  <Clock size={16} />
                </div>
                <h2 className="text-[15px] font-bold text-[#2a2118] truncate" style={{ fontFamily: "inherit" }}>
                  Busy hours
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-[#7f756e] shrink-0" style={{ whiteSpace: "nowrap" }}>
                Peak transaction times
              </span>
            </div>

            <div className="bg-[#f7f3ed]/60 rounded-xl p-2 pt-3">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={hourlyRows.map((h) => ({ ...h, label: fmtHour(h.hour) }))}>
                  <XAxis dataKey="label" tick={{ fill: "#7f756e", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: "var(--bg-sunken)" }} />
                  <Bar dataKey="revenue" name="Sales" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {peakHour && (
              <div className="flex items-center justify-between gap-2 pt-1.5 text-[11px] text-[#7f756e] font-medium border-t border-[#d0c4bc]/30">
                <span>
                  Highest volume: <strong className="text-[#2a2118]">{fmtHour(peakHour.hour).toUpperCase()}</strong>
                </span>
                <span className="shrink-0 tabular" style={{ whiteSpace: "nowrap" }}>
                  {peakHour.count ? `${peakHour.count} bills peak` : formatCurrency(peakHour.revenue)}
                </span>
              </div>
            )}
          </div>
        )}
      </>
    );
  }

  if (tab === "products") {
    const showProfit = canSeeProfit && data.topProducts.some((p) => p.profit !== undefined);
    return (
      <div className="card" style={{ overflow: "hidden" }}>
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Product</Th>
              <Th align="right">Qty sold</Th>
              <Th align="right">Revenue</Th>
              {showProfit && <Th align="right">Profit</Th>}
              <Th align="right">Bills</Th>
            </tr>
          </thead>
          <tbody>
            {data.topProducts.map((p, i) => (
              <tr key={p.productId}>
                <Td label="#" muted>{i + 1}</Td>
                <Td primary style={{ fontWeight: 500 }}>{p.productName}</Td>
                <Td label="Qty sold" align="right" mono>{formatQty(p.totalSold)}</Td>
                <Td label="Revenue" align="right" mono>{formatCurrency(p.totalRevenue)}</Td>
                {showProfit && (
                  <Td label="Profit" align="right" mono style={{ color: p.profit < 0 ? "var(--danger)" : "var(--success)" }}>
                    {formatCurrency(p.profit)}
                  </Td>
                )}
                <Td label="Bills" align="right" mono>{p.orderCount}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!data.topProducts.length && <EmptyState icon={ShoppingBag} title="No sales in this period" />}
      </div>
    );
  }

  if (tab === "categories") {
    const showProfit = canSeeProfit && data.categories.some((c) => c.profit !== undefined);
    return (
      <div className="card" style={{ overflow: "hidden" }}>
        <Table>
          <thead>
            <tr>
              <Th>Category</Th>
              <Th align="right">Qty</Th>
              <Th align="right">Revenue</Th>
              {showProfit && <Th align="right">Profit</Th>}
            </tr>
          </thead>
          <tbody>
            {data.categories.map((c) => (
              <tr key={c.category}>
                <Td primary style={{ fontWeight: 500 }}>{c.category}</Td>
                <Td label="Qty" align="right" mono>{formatQty(c.qty)}</Td>
                <Td label="Revenue" align="right" mono>{formatCurrency(c.revenue)}</Td>
                {showProfit && <Td label="Profit" align="right" mono>{formatCurrency(c.profit)}</Td>}
              </tr>
            ))}
          </tbody>
        </Table>
        {!data.categories.length && <EmptyState icon={Layers} title="No sales in this period" />}
      </div>
    );
  }

  if (tab === "gst")
    return (
      <>
        <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
          <MiniStat label="Taxable value" value={formatCurrency(data.totals.taxable)} />
          <MiniStat label="Output tax (sales)" value={formatCurrency(data.totals.outputTax)} />
          <MiniStat label="Input tax (purchases)" value={formatCurrency(data.totals.inputTax)} tone="success" />
          <MiniStat label="Net payable" value={formatCurrency(data.totals.netPayable)} tone="accent" />
        </div>
        <div className="card" style={{ overflow: "hidden", marginBottom: 16 }}>
          <div style={{ padding: "12px 16px", fontSize: 13, fontWeight: 600, borderBottom: "1px solid var(--border)" }}>Rate-wise summary {data.gstNumber ? `· GSTIN ${data.gstNumber}` : ""}</div>
          <Table minWidth={720}>
            <thead>
              <tr>
                <Th>GST rate</Th>
                <Th>Supply</Th>
                <Th align="right">Taxable</Th>
                <Th align="right">CGST</Th>
                <Th align="right">SGST</Th>
                <Th align="right">IGST</Th>
                <Th align="right">Total tax</Th>
                <Th align="right">Invoice value</Th>
              </tr>
            </thead>
            <tbody>
              {/* Intra-state and inter-state sales at the same rate are separate rows:
                  GSTR-1 reports CGST+SGST and IGST separately. */}
              {data.slabs.map((s) => (
                <tr key={`${s.rate}-${s.interState ? "inter" : "intra"}`}>
                  <Td primary>{s.rate}%</Td>
                  <Td label="Supply" muted style={{ fontSize: 12.5 }}>{s.interState ? "Inter-state" : "Intra-state"}</Td>
                  <Td label="Taxable" align="right" mono>{formatCurrency(s.taxable)}</Td>
                  <Td label="CGST" align="right" mono muted={!s.cgst}>{formatCurrency(s.cgst)}</Td>
                  <Td label="SGST" align="right" mono muted={!s.sgst}>{formatCurrency(s.sgst)}</Td>
                  <Td label="IGST" align="right" mono muted={!s.igst}>{formatCurrency(s.igst)}</Td>
                  <Td label="Total tax" align="right" mono>{formatCurrency(s.tax)}</Td>
                  <Td label="Invoice value" align="right" mono>{formatCurrency(s.total)}</Td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 600, background: "var(--bg-sunken)" }}>
                <Td primary colSpan={2}>Total</Td>
                <Td label="Taxable" align="right" mono>{formatCurrency(data.totals.taxable)}</Td>
                <Td label="CGST" align="right" mono>{formatCurrency(data.totals.cgst)}</Td>
                <Td label="SGST" align="right" mono>{formatCurrency(data.totals.sgst)}</Td>
                <Td label="IGST" align="right" mono>{formatCurrency(data.totals.igst)}</Td>
                <Td label="Total tax" align="right" mono>{formatCurrency(data.totals.outputTax)}</Td>
                <Td />
              </tr>
            </tfoot>
          </Table>
        </div>
        <div className="card" style={{ overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", fontSize: 13, fontWeight: 600, borderBottom: "1px solid var(--border)" }}>HSN summary</div>
          <Table>
            <thead>
              <tr>
                <Th>HSN</Th>
                <Th>Rate</Th>
                <Th align="right">Qty</Th>
                <Th align="right">Taxable</Th>
                <Th align="right">Tax</Th>
              </tr>
            </thead>
            <tbody>
              {data.hsn.map((h) => (
                <tr key={`${h.hsn}-${h.rate}`}>
                  <Td primary mono>{h.hsn}</Td>
                  <Td label="Rate">{h.rate}%</Td>
                  <Td label="Qty" align="right" mono>{formatQty(h.qty)}</Td>
                  <Td label="Taxable" align="right" mono>{formatCurrency(h.taxable)}</Td>
                  <Td label="Tax" align="right" mono>{formatCurrency(h.tax)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </>
    );

  if (tab === "profit") {
    const s = data.summary;
    return (
      <>
        <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
          <MiniStat label="Sales (incl. tax)" value={formatCurrency(s.revenue)} />
          <MiniStat label="Tax" value={formatCurrency(s.tax)} />
          <MiniStat label="Cost of goods" value={formatCurrency(s.cost)} />
          <MiniStat label="Gross profit" value={formatCurrency(s.grossProfit)} tone="success" />
          <MiniStat label="Expenses" value={formatCurrency(s.expenses)} tone="danger" />
          <MiniStat label="Net profit" value={formatCurrency(s.netProfit)} tone={s.netProfit >= 0 ? "success" : "danger"} />
        </div>
        <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 12 }}>
          Profit uses each product's cost price at the time of sale. Keep cost prices updated (Purchases do this automatically). Margin: {s.margin}%
        </p>
        <div className="grid-main-side">
          <div className="card" style={{ overflow: "hidden" }}>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th align="right">Sales</Th>
                  <Th align="right">Cost</Th>
                  <Th align="right">Gross profit</Th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map((d) => (
                  <tr key={d.date}>
                    <Td primary>{formatDate(d.date)}</Td>
                    <Td label="Sales" align="right" mono>{formatCurrency(d.revenue)}</Td>
                    <Td label="Cost" align="right" mono>{formatCurrency(d.cost)}</Td>
                    <Td label="Gross profit" align="right" mono style={{ color: d.profit < 0 ? "var(--danger)" : "var(--success)" }}>
                      {formatCurrency(d.profit)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <div className="card" style={{ padding: 18 }}>
            <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Expenses by category</p>
            {data.expenses.length === 0 && <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No expenses recorded</p>}
            {data.expenses.map((e) => (
              <div key={e.category} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                <span>{e.category}</span>
                <b className="tabular">{formatCurrency(e.total)}</b>
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (tab === "staff")
    return (
      <div className="card" style={{ overflow: "hidden" }}>
        <Table>
          <thead>
            <tr>
              <Th>Cashier</Th>
              <Th align="right">Bills</Th>
              <Th align="right">Sales</Th>
              <Th align="right">Discounts given</Th>
              <Th align="right">Cancelled</Th>
            </tr>
          </thead>
          <tbody>
            {data.staff.map((s) => (
              <tr key={s.cashier}>
                <Td primary style={{ fontWeight: 500 }}>{s.cashier}</Td>
                <Td label="Bills" align="right" mono>{s.bills}</Td>
                <Td label="Sales" align="right" mono>{formatCurrency(s.revenue)}</Td>
                <Td label="Discounts given" align="right" mono>{formatCurrency(s.discount)}</Td>
                <Td label="Cancelled" align="right" mono style={{ color: s.cancelled ? "var(--danger)" : undefined }}>
                  {s.cancelled}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!data.staff.length && <EmptyState icon={Users} title="No sales in this period" />}
      </div>
    );

  if (tab === "stock") {
    const showStockValue = canSeeProfit && data.some((r) => r.stockValue !== undefined && r.stockValue !== null);
    const value = showStockValue ? data.reduce((a, r) => a + (Number(r.stockValue) || 0), 0) : 0;
    return (
      <>
        <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
          <MiniStat label="Products" value={data.length} />
          {showStockValue && <MiniStat label="Closing stock value (cost)" value={formatCurrency(value)} tone="accent" />}
        </div>
        <div className="card" style={{ overflow: "hidden" }}>
          <Table minWidth={900}>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th align="right">Opening</Th>
                <Th align="right">Inward</Th>
                <Th align="right">Sold</Th>
                <Th align="right">Adjust</Th>
                <Th align="right">Closing</Th>
                {showStockValue && <Th align="right">Value</Th>}
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <Td primary>
                    <p style={{ fontWeight: 500 }}>{r.name}</p>
                    <p style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{[r.category, r.barcode].filter(Boolean).join(" · ")}</p>
                  </Td>
                  <Td label="Opening" align="right" mono>{formatQty(r.openingStock)}</Td>
                  <Td label="Inward" align="right" mono>{formatQty(r.inward)}</Td>
                  <Td label="Sold" align="right" mono>{formatQty(r.soldQty)}</Td>
                  <Td label="Adjust" align="right" mono>{formatQty(r.adjustment)}</Td>
                  <Td label="Closing" align="right" mono style={{ fontWeight: 600 }}>
                    {formatQty(r.closingStock, r.unit)}
                  </Td>
                  {showStockValue && <Td label="Value" align="right" mono>{formatCurrency(r.stockValue)}</Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </>
    );
  }

  if (tab === "expiry") {
    const rows = [...data.expired, ...data.expiring];
    const showRiskValue = canSeeProfit && data.valueAtRisk !== undefined && data.valueAtRisk !== null;
    return (
      <>
        <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
          <MiniStat label="Already expired" value={data.expired.length} tone="danger" />
          <MiniStat label={`Expiring in ${data.days} days`} value={data.expiring.length} tone="accent" />
          {showRiskValue && <MiniStat label="Stock value at risk" value={formatCurrency(data.valueAtRisk)} />}
        </div>
        <div className="card" style={{ overflow: "hidden" }}>
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Batch</Th>
                <Th>Expiry</Th>
                <Th align="right">Stock</Th>
                <Th align="center">Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <Td primary style={{ fontWeight: 500 }}>{p.name}</Td>
                  <Td label="Batch" muted>{p.batchNo || "—"}</Td>
                  <Td label="Expiry">{formatDate(p.expiryDate)}</Td>
                  <Td label="Stock" align="right" mono>{formatQty(p.quantity, p.unit)}</Td>
                  <Td label="Status" align="center">{p.expiryDate < data.today ? <Pill tone="danger">Expired</Pill> : <Pill tone="warning">Expiring</Pill>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {!rows.length && <EmptyState icon={Clock} title="Nothing expiring" description="Great — no products expire in this window." />}
        </div>
      </>
    );
  }
  if (tab === "audit") {
    const logs = data?.logs || [];
    const priceCount = logs.filter((l) => l.action === "PRICE_CHANGE").length;
    const billCount = logs.filter((l) => l.action.startsWith("BILL_") || l.action === "DISCOUNT_APPLIED").length;
    const staffCount = logs.filter((l) => l.action.startsWith("STAFF_") || l.action.startsWith("SETTINGS_")).length;

    const actionTone = (action) => {
      if (action === "BILL_CANCELLED" || action === "STAFF_DELETED") return "danger";
      if (action === "BILL_RETURN" || action === "PRICE_CHANGE") return "warning";
      if (action === "DISCOUNT_APPLIED") return "accent";
      return "muted";
    };

    const renderAuditDiff = (log) => {
      if (log.diff && Object.keys(log.diff).length > 0) {
        return (
          <div style={{ fontSize: 12 }}>
            {Object.entries(log.diff).map(([k, v]) => (
              <div key={k} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>{k}:</span>
                <span style={{ textDecoration: v.from !== null && v.from !== undefined ? "line-through" : "none", color: "var(--text-muted)" }}>
                  {typeof v.from === "object" ? JSON.stringify(v.from) : String(v.from ?? "—")}
                </span>
                <span>→</span>
                <span style={{ fontWeight: 600 }}>
                  {typeof v.to === "object" ? JSON.stringify(v.to) : String(v.to ?? "—")}
                </span>
              </div>
            ))}
          </div>
        );
      }
      if (log.details && Object.keys(log.details).length > 0) {
        return (
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {Object.entries(log.details)
              .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
              .join(" · ")}
          </div>
        );
      }
      return <span style={{ color: "var(--text-muted)", fontSize: 12 }}>—</span>;
    };

    return (
      <>
        <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
          <MiniStat label="Total Audited Events" value={logs.length} />
          <MiniStat label="Price Changes" value={priceCount} tone="warning" />
          <MiniStat label="Discounts & Cancellations" value={billCount} tone="danger" />
          <MiniStat label="Staff & Setting Changes" value={staffCount} tone="accent" />
        </div>
        <div className="card" style={{ overflow: "hidden" }}>
          <Table>
            <thead>
              <tr>
                <Th>Timestamp</Th>
                <Th>Action</Th>
                <Th>Target Entity</Th>
                <Th>User</Th>
                <Th>Details / Changes</Th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <Td primary style={{ whiteSpace: "nowrap", fontSize: 12.5 }}>{formatDate(l.createdAt)}</Td>
                  <Td label="Action">
                    <Pill tone={actionTone(l.action)}>{(l.action || "").replace(/_/g, " ")}</Pill>
                  </Td>
                  <Td label="Target entity">
                    <span style={{ fontWeight: 500 }}>{l.entityType}</span>
                    {l.entityId && (
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)", marginLeft: 6 }}>
                        #{l.entityId}
                      </span>
                    )}
                  </Td>
                  <Td label="User">
                    <span style={{ fontWeight: 500 }}>{l.username || "system"}</span>
                    {l.userRole && (
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)", marginLeft: 6 }}>
                        ({l.userRole})
                      </span>
                    )}
                  </Td>
                  <Td label="Details / Changes">{renderAuditDiff(l)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {!logs.length && (
            <EmptyState
              icon={ShieldCheck}
              title="No audit events found"
              description="No price changes, discounts, cancellations, or configuration changes recorded for this date range."
            />
          )}
        </div>
      </>
    );
  }

  return null;
}
