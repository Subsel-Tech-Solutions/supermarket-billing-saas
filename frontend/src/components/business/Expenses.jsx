// src/components/business/Expenses.jsx — record daily shop expenses
import React, { useCallback, useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom";
import toast from "react-hot-toast";
import {
  Wallet,
  Plus,
  Edit2,
  Trash2,
  Download,
  Calendar,
  SlidersHorizontal,
  Search,
  X,
  Check,
  RotateCcw,
  Receipt,
  TrendingUp,
  Layers,
} from "lucide-react";
import { expenseAPI } from "../../services/api";
import {
  formatCurrency,
  formatDate,
  getErrorMessage,
  num,
  todayStr,
  monthStartStr,
  downloadCSV,
  ymd,
} from "../../utils/helpers";
import { useSettings } from "../../context/SettingsContext";
import {
  Page,
  PageLoader,
  EmptyState,
  Table,
  Th,
  Td,
  Spinner,
  ConfirmDialog,
  Pagination,
} from "../shared/UI";

const emptyForm = (cat) => ({
  category: cat,
  amount: "",
  expenseDate: todayStr(),
  paymentMethod: "cash",
  paidTo: "",
  reference: "",
  notes: "",
});

const PAYMENT_METHODS = [
  ["cash", "CASH"],
  ["upi", "UPI"],
  ["bank", "BANK"],
  ["card", "CARD"],
  ["cheque", "CHEQUE"],
];

function buildDatePresets() {
  const now = new Date();
  const today = ymd(now);
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  const yesterday = ymd(yest);
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 6);
  const lastMonthStart = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const lastMonthEnd = ymd(new Date(now.getFullYear(), now.getMonth(), 0));
  return [
    ["today", "Today", today, today],
    ["yesterday", "Yesterday", yesterday, yesterday],
    ["week", "Last 7 days", ymd(weekStart), today],
    ["month", "This month", monthStartStr(), today],
    ["lastMonth", "Last month", lastMonthStart, lastMonthEnd],
  ];
}

export default function Expenses() {
  const { settings } = useSettings();
  const cats = settings.expenseCategories?.length ? settings.expenseCategories : ["General"];
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState({ startDate: monthStartStr(), endDate: todayStr(), category: "" });
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFilter, setDraftFilter] = useState({
    startDate: monthStartStr(),
    endDate: todayStr(),
    category: "",
    paymentMethod: "",
  });
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(emptyForm(cats[0]));
  const [saving, setSaving] = useState(false);
  const [del, setDel] = useState(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 50, startDate: range.startDate, endDate: range.endDate };
      if (range.category) params.category = range.category;
      const r = await expenseAPI.getAll(params);
      setRows(r.data.data.expenses || []);
      setPages(r.data.data.pages || 1);
      setSummary(r.data.data.summary || null);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [page, range]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!filterOpen && !edit) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setFilterOpen(false);
        setEdit(null);
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [filterOpen, edit]);

  const open = (e) => {
    setEdit(e || {});
    setForm(e ? { ...emptyForm(cats[0]), ...e } : emptyForm(cats[0]));
  };

  const save = async () => {
    if (!(num(form.amount) > 0)) return toast.error("Enter a valid amount");
    setSaving(true);
    try {
      if (edit?.id) await expenseAPI.update(edit.id, form);
      else await expenseAPI.create(form);
      toast.success("Expense saved");
      setEdit(null);
      load();
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const allCats = useMemo(
    () => [...new Set([...cats, ...(summary?.byCategory || []).map((c) => c.category)])],
    [cats, summary],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((e) => {
      if (paymentFilter && e.paymentMethod !== paymentFilter) return false;
      if (!q) return true;
      return [e.category, e.paidTo, e.reference, e.notes, e.paymentMethod].some((v) =>
        String(v || "").toLowerCase().includes(q),
      );
    });
  }, [rows, paymentFilter, search]);

  const datePresets = useMemo(() => buildDatePresets(), []);
  const activePreset = datePresets.find(([, , s, e]) => range.startDate === s && range.endDate === e);
  const draftPresetKey =
    datePresets.find(([, , s, e]) => draftFilter.startDate === s && draftFilter.endDate === e)?.[0] || "";

  const isCustomDate = !activePreset || activePreset[0] !== "month";
  const activeFilterCount = [range.category, paymentFilter, isCustomDate].filter(Boolean).length;

  const openFilterModal = () => {
    setDraftFilter({
      startDate: range.startDate,
      endDate: range.endDate,
      category: range.category,
      paymentMethod: paymentFilter,
    });
    setFilterOpen(true);
  };

  const applyFilterModal = () => {
    setPage(1);
    setRange({
      startDate: draftFilter.startDate,
      endDate: draftFilter.endDate,
      category: draftFilter.category,
    });
    setPaymentFilter(draftFilter.paymentMethod);
    setFilterOpen(false);
  };

  const resetAllFilters = () => {
    const defStart = monthStartStr();
    const defEnd = todayStr();
    setPage(1);
    setSearch("");
    setPaymentFilter("");
    setRange({ startDate: defStart, endDate: defEnd, category: "" });
    setDraftFilter({ startDate: defStart, endDate: defEnd, category: "", paymentMethod: "" });
    setFilterOpen(false);
  };

  const topCategory = useMemo(() => {
    const list = summary?.byCategory || [];
    if (!list.length) return null;
    return [...list].sort((a, b) => num(b.total) - num(a.total))[0];
  }, [summary]);

  const totalAmount = num(summary?.totalAmount);
  const avgExpense = filteredRows.length
    ? filteredRows.reduce((acc, r) => acc + num(r.amount), 0) / filteredRows.length
    : 0;

  return (
    <Page maxWidth={1280}>
      {/* Page Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1 mb-4" style={{ fontVariantNumeric: "tabular-nums" }}>
        <div className="flex flex-col min-w-0">
          <h1
            className="text-[28px] leading-[34px] font-semibold tracking-[-0.01em] text-[#2a2118]"
            style={{ fontFamily: "inherit" }}
          >
            Expenses
          </h1>
          <div className="flex items-center gap-1.5 mt-1 text-[#4d453f] min-w-0">
            <Calendar size={14} className="text-[#785a00] shrink-0" />
            <span className="text-[12.5px] font-medium tracking-tight truncate">
              {`${formatDate(range.startDate)} – ${formatDate(range.endDate)} · Shop costs & overheads`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            disabled={!filteredRows.length}
            onClick={() =>
              downloadCSV("expenses.csv", [
                ["Date", "Category", "Paid to", "Method", "Reference", "Notes", "Amount"],
                ...filteredRows.map((e) => [
                  e.expenseDate,
                  e.category,
                  e.paidTo,
                  e.paymentMethod,
                  e.reference,
                  e.notes,
                  e.amount,
                ]),
              ])
            }
            className="h-11 px-3.5 rounded-xl flex items-center justify-center gap-1.5 bg-[#fffdf9] text-[#2a2118] border border-[#d0c4bc]/40 shadow-sm text-[12.5px] font-semibold cursor-pointer active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <Download size={15} className="text-[#785a00] shrink-0" />
            <span style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>Export</span>
          </button>

          <button
            type="button"
            onClick={() => open(null)}
            className="flex-1 sm:flex-none h-11 px-4 rounded-xl bg-[#1c140d] text-white text-[13px] font-bold shadow-sm border-0 cursor-pointer active:scale-95 transition-transform flex items-center justify-center gap-1.5"
          >
            <Plus size={16} className="text-[#ebc163] shrink-0" />
            <span style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>Add expense</span>
          </button>
        </div>
      </div>

      {/* Mobile & Tablet (<1024px): Search Beside Filter Icon Card */}
      <div className="lg:hidden bg-[#fffdf9] rounded-2xl p-3 mb-3.5 shadow-sm border border-[#d0c4bc]/30 flex flex-col gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0 flex items-center h-11 rounded-xl px-3 gap-2 bg-[#f7f3ed] border border-[#d0c4bc]/30">
            <Search size={16} className="text-[#7f756e] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search payee, notes, ref..."
              className="w-full min-w-0 bg-transparent border-0 outline-none text-[14px] text-[#2a2118] placeholder:text-[#7f756e]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="w-6 h-6 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer text-[#7f756e] shrink-0"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-label="Open expense filters"
            aria-expanded={filterOpen}
            onClick={openFilterModal}
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center border cursor-pointer active:scale-95 transition shrink-0 ${
              activeFilterCount > 0
                ? "bg-[#1c140d] text-white border-[#1c140d]"
                : "bg-[#f7f3ed] text-[#4d453f] border-[#d0c4bc]/30"
            }`}
          >
            <SlidersHorizontal size={18} className={activeFilterCount > 0 ? "text-[#ebc163]" : "text-[#785a00]"} />
            {activeFilterCount > 0 && (
              <span
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#ebc163] text-[#1c140d] text-[10px] font-bold flex items-center justify-center"
                style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={openFilterModal}
          className="flex items-center justify-between gap-2 px-1 py-0.5 text-[11.5px] text-[#7f756e] bg-transparent border-0 cursor-pointer text-left"
        >
          <span className="truncate font-medium">
            {activePreset ? activePreset[1] : "Custom range"}
            {range.category ? ` · ${range.category}` : ""}
            {paymentFilter ? ` · ${paymentFilter.toUpperCase()}` : ""}
          </span>
          <span className="text-[#785a00] font-semibold shrink-0" style={{ whiteSpace: "nowrap" }}>
            Edit filters
          </span>
        </button>
      </div>

      {/* Desktop (>=1024px): Search, Date Range, Category & Filter Popup */}
      <div className="hidden lg:flex items-center justify-between gap-2.5 flex-wrap bg-[#fffdf9] rounded-2xl p-3 px-4 mb-4 shadow-sm border border-[#d0c4bc]/30">
        <div className="relative flex-1 min-w-[180px] max-w-[260px] flex items-center h-10 rounded-xl px-3 gap-2 bg-[#f7f3ed] border border-[#d0c4bc]/30">
          <Search size={15} className="text-[#7f756e] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search payee, notes, ref..."
            className="w-full min-w-0 bg-transparent border-0 outline-none text-[13.5px] text-[#2a2118] placeholder:text-[#7f756e]"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="w-5 h-5 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer text-[#7f756e]"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="date"
            aria-label="From date"
            className="input-field h-10 rounded-xl"
            style={{ width: 138, flex: "0 0 auto" }}
            value={range.startDate}
            onChange={(e) => {
              setPage(1);
              setRange((r) => ({ ...r, startDate: e.target.value }));
            }}
          />
          <span className="text-[12px] text-[#7f756e]">to</span>
          <input
            type="date"
            aria-label="To date"
            className="input-field h-10 rounded-xl"
            style={{ width: 138, flex: "0 0 auto" }}
            value={range.endDate}
            onChange={(e) => {
              setPage(1);
              setRange((r) => ({ ...r, endDate: e.target.value }));
            }}
          />
          <select
            aria-label="Filter category"
            className="input-field h-10 rounded-xl"
            style={{ width: 152, flex: "0 0 auto" }}
            value={range.category}
            onChange={(e) => {
              setPage(1);
              setRange((r) => ({ ...r, category: e.target.value }));
            }}
          >
            <option value="">All categories</option>
            {allCats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Open more expense filters"
            onClick={openFilterModal}
            className="h-10 px-3 rounded-xl bg-[#f7f3ed] hover:bg-[#ebe8e2] text-[#2a2118] flex items-center gap-1.5 border border-[#d0c4bc]/30 cursor-pointer text-[12px] font-semibold shrink-0"
          >
            <SlidersHorizontal size={14} className="text-[#785a00]" />
            <span>More</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards + Interactive Category Breakdown */}
      {summary && (
        <div className="space-y-2.5 mb-4" style={{ fontVariantNumeric: "tabular-nums" }}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-2xl p-4 bg-[#1c140d] text-white shadow-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#d1c7bd] block">
                  Total Expenses
                </span>
                <span
                  className="text-[22px] sm:text-[24px] font-bold text-white tracking-tight block mt-1 tabular"
                  style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                >
                  {formatCurrency(totalAmount)}
                </span>
                <span className="text-[11.5px] text-[#ebc163] font-medium block mt-0.5">
                  {filteredRows.length} {filteredRows.length === 1 ? "entry" : "entries"} shown
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center text-[#ebc163] shrink-0">
                <Wallet size={21} />
              </div>
            </div>

            <div className="rounded-2xl p-4 bg-[#fffdf9] border border-[#d0c4bc]/30 shadow-sm flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7f756e] block">
                  Top Category
                </span>
                <span className="text-[16px] font-bold text-[#2a2118] block mt-1 truncate">
                  {topCategory?.category || "—"}
                </span>
                <span
                  className="text-[12.5px] font-semibold text-[#ba1a1a] block mt-0.5 tabular"
                  style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                >
                  {topCategory ? formatCurrency(topCategory.total) : formatCurrency(0)}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#ffdf9c]/45 flex items-center justify-center text-[#5b4300] shrink-0">
                <TrendingUp size={19} />
              </div>
            </div>

            <div className="rounded-2xl p-4 bg-[#fffdf9] border border-[#d0c4bc]/30 shadow-sm flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7f756e] block">
                  Avg per Entry
                </span>
                <span
                  className="text-[18px] font-bold text-[#2a2118] block mt-1 tabular"
                  style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                >
                  {formatCurrency(avgExpense)}
                </span>
                <span className="text-[11.5px] text-[#7f756e] font-medium block mt-0.5 truncate">
                  {(summary.byCategory || []).length} active{" "}
                  {(summary.byCategory || []).length === 1 ? "category" : "categories"}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#ebe8e2] flex items-center justify-center text-[#4d453f] shrink-0">
                <Layers size={19} />
              </div>
            </div>
          </div>

          {summary.byCategory?.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setRange((r) => ({ ...r, category: "" }));
                }}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition ${
                  !range.category
                    ? "bg-[#2a2118] text-white border-[#2a2118]"
                    : "bg-[#fffdf9] text-[#4d453f] border-[#d0c4bc]/40"
                }`}
              >
                All ({formatCurrency(totalAmount)})
              </button>
              {summary.byCategory.map((c) => {
                const selected = range.category === c.category;
                return (
                  <button
                    key={c.category}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setRange((r) => ({ ...r, category: selected ? "" : c.category }));
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition flex items-center gap-1.5 ${
                      selected
                        ? "bg-[#2a2118] text-white border-[#2a2118]"
                        : "bg-[#fffdf9] text-[#2a2118] border-[#d0c4bc]/40 hover:bg-[#f7f3ed]"
                    }`}
                  >
                    <span>{c.category}</span>
                    <span
                      className={`font-mono text-[11px] tabular ${selected ? "text-[#ebc163]" : "text-[#785a00]"}`}
                      style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                    >
                      {formatCurrency(c.total)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Expenses List (Mobile Cards + Desktop Table) */}
      {loading ? (
        <div className="bg-[#fffdf9] rounded-2xl border border-[#d0c4bc]/30 shadow-sm p-6">
          <PageLoader />
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="bg-[#fffdf9] rounded-2xl border border-[#d0c4bc]/30 shadow-sm p-6">
          <EmptyState
            icon={Wallet}
            title={rows.length === 0 ? "No expenses in this period" : "No matching expenses"}
            description={
              rows.length === 0
                ? "Record daily costs like rent, electricity, transport or supplies."
                : "Try clearing search or filter criteria."
            }
            action={
              (search || activeFilterCount > 0) && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="h-10 px-4 rounded-xl bg-[#f7f3ed] text-[#2a2118] border border-[#d0c4bc]/40 text-[12.5px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RotateCcw size={14} />
                  <span>Reset filters</span>
                </button>
              )
            }
          />
        </div>
      ) : isMobile ? (
        <>
          {/* Mobile Cards (<768px) */}
          <div className="space-y-2.5">
            {filteredRows.map((e) => {
              const meta = [e.paidTo, e.reference ? `Ref: ${e.reference}` : "", e.notes].filter(Boolean).join(" · ");
              return (
                <article
                  key={e.id}
                  className="bg-[#fffdf9] rounded-2xl p-3.5 shadow-sm border border-[#d0c4bc]/30 space-y-2.5"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#ffdf9c]/45 flex items-center justify-center text-[#5b4300] shrink-0 mt-0.5">
                        <Receipt size={17} />
                      </div>
                      <div className="min-w-0">
                        <h3
                          className="text-[14.5px] font-bold text-[#2a2118] leading-snug truncate"
                          style={{ fontFamily: "inherit" }}
                        >
                          {e.category}
                        </h3>
                        <span className="text-[11.5px] text-[#7f756e] font-medium block">
                          {formatDate(e.expenseDate)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className="text-[15.5px] font-bold text-[#ba1a1a] font-mono block tabular"
                        style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                      >
                        {formatCurrency(e.amount)}
                      </span>
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#ebe8e2] text-[#4d453f] mt-0.5"
                        style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
                      >
                        {String(e.paymentMethod || "cash").toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {meta && (
                    <div className="rounded-xl bg-[#f7f3ed]/85 px-3 py-2 text-[12px] text-[#4d453f] leading-snug">
                      {meta}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#d0c4bc]/25">
                    <button
                      type="button"
                      onClick={() => open(e)}
                      aria-label="Edit"
                      className="h-9 px-3 rounded-xl bg-[#f7f3ed] text-[#2a2118] border border-[#d0c4bc]/30 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <Edit2 size={13} className="text-[#785a00]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDel(e)}
                      aria-label="Delete"
                      className="h-9 px-3 rounded-xl bg-[#ffdad6]/50 text-[#93000a] border-0 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
            <Pagination page={page} pages={pages} onChange={setPage} />
          </div>
        </>
      ) : (
        <>
          {/* Desktop Table (>=768px) */}
          <div className="bg-[#fffdf9] rounded-2xl border border-[#d0c4bc]/30 shadow-sm overflow-hidden">
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Category</Th>
                  <Th>Paid to / notes</Th>
                  <Th>Method</Th>
                  <Th align="right">Amount</Th>
                  <Th align="center">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((e) => (
                  <tr key={e.id} className="table-row-hover">
                    <Td primary muted>
                      {formatDate(e.expenseDate)}
                    </Td>
                    <Td label="Category" style={{ fontWeight: 600 }}>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[#ffdf9c]/45 text-[#5b4300]">
                        {e.category}
                      </span>
                    </Td>
                    <Td label="Paid to / notes" muted>
                      {[e.paidTo, e.reference, e.notes].filter(Boolean).join(" · ") || "—"}
                    </Td>
                    <Td label="Method">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-[#ebe8e2] text-[#4d453f]">
                        {String(e.paymentMethod || "cash").toUpperCase()}
                      </span>
                    </Td>
                    <Td label="Amount" align="right" mono style={{ fontWeight: 700, color: "#ba1a1a" }}>
                      {formatCurrency(e.amount)}
                    </Td>
                    <Td actions align="center">
                      <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: "5px 9px" }}
                          onClick={() => open(e)}
                          aria-label="Edit"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: "5px 9px", color: "#ba1a1a" }}
                          onClick={() => setDel(e)}
                          aria-label="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pages={pages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Filter Expenses Bottom Sheet Modal */}
      {filterOpen &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
            <div
              className="absolute inset-0 bg-[#2a2118]/40 backdrop-blur-sm transition-opacity"
              onClick={() => setFilterOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Filter Expenses"
              className="relative z-10 w-full max-w-md mx-auto rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden"
              style={{ background: "#fffdf9" }}
            >
              <div className="w-full flex items-center justify-center pt-3 pb-1 md:hidden">
                <div className="w-10 h-1 rounded-full bg-[#d0c4bc]/60" />
              </div>

              <div className="flex items-center justify-between px-5 py-3 border-b border-[#d0c4bc]/30 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#ffdf9c]/45 flex items-center justify-center text-[#5b4300] shrink-0">
                    <SlidersHorizontal size={17} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16.5px] font-bold text-[#2a2118] leading-tight truncate" style={{ fontFamily: "inherit" }}>
                      Filter Expenses
                    </h2>
                    <span className="text-[11px] text-[#7f756e] leading-none block truncate">
                      Filter by period, category or payment
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close expense filters"
                  onClick={() => setFilterOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#f7f3ed] flex items-center justify-center text-[#4d453f] hover:text-[#1c1c18] border-0 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-4 space-y-4">
                <div className="space-y-2">
                  <span className="text-[11px] uppercase tracking-wider text-[#7f756e] font-bold block">
                    Quick Presets
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {datePresets.map(([k, label, s, e]) => {
                      const active = draftPresetKey === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setDraftFilter((f) => ({ ...f, startDate: s, endDate: e }))}
                          className={`px-3 py-1.5 rounded-full text-[11.5px] border-0 cursor-pointer flex items-center gap-1 ${
                            active
                              ? "bg-[#2a2118] text-white font-bold shadow-sm"
                              : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                          }`}
                        >
                          {active && <Check size={13} className="text-[#ffdf9c]" strokeWidth={2.5} />}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[10.5px] text-[#7f756e] uppercase font-semibold">From Date</label>
                    <input
                      type="date"
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      value={draftFilter.startDate}
                      onChange={(e) => setDraftFilter((f) => ({ ...f, startDate: e.target.value }))}
                    />
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-[10.5px] text-[#7f756e] uppercase font-semibold">To Date</label>
                    <input
                      type="date"
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      value={draftFilter.endDate}
                      onChange={(e) => setDraftFilter((f) => ({ ...f, endDate: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] uppercase tracking-wider text-[#7f756e] font-bold block">
                    Category
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDraftFilter((f) => ({ ...f, category: "" }))}
                      className={`px-3 py-1.5 rounded-full text-[12px] border-0 cursor-pointer ${
                        !draftFilter.category ? "bg-[#2a2118] text-white font-bold" : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                      }`}
                    >
                      All categories
                    </button>
                    {allCats.map((c) => {
                      const active = draftFilter.category === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setDraftFilter((f) => ({ ...f, category: active ? "" : c }))}
                          className={`px-3 py-1.5 rounded-full text-[12px] border-0 cursor-pointer ${
                            active ? "bg-[#2a2118] text-white font-bold" : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] uppercase tracking-wider text-[#7f756e] font-bold block">
                    Payment Method
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDraftFilter((f) => ({ ...f, paymentMethod: "" }))}
                      className={`px-3 py-1.5 rounded-full text-[12px] border-0 cursor-pointer ${
                        !draftFilter.paymentMethod
                          ? "bg-[#2a2118] text-white font-bold"
                          : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                      }`}
                    >
                      All methods
                    </button>
                    {PAYMENT_METHODS.map(([val, lbl]) => {
                      const active = draftFilter.paymentMethod === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setDraftFilter((f) => ({ ...f, paymentMethod: active ? "" : val }))}
                          className={`px-3 py-1.5 rounded-full text-[12px] border-0 cursor-pointer ${
                            active ? "bg-[#2a2118] text-white font-bold" : "bg-[#f7f3ed] text-[#4d453f] font-semibold"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-3 px-5 py-3 border-t border-[#d0c4bc]/30 bg-[#f7f3ed]/60 shrink-0"
                style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
              >
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="h-11 px-4 rounded-xl bg-[#ebe8e2] text-[#2a2118] text-[13px] font-semibold border-0 cursor-pointer flex items-center gap-1.5 active:scale-95 transition"
                >
                  <RotateCcw size={15} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={applyFilterModal}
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

      {/* Add / Edit Expense Portaled Bottom Sheet Modal */}
      {edit &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
            <div
              className="absolute inset-0 bg-[#2a2118]/45 backdrop-blur-sm transition-opacity"
              onClick={() => setEdit(null)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={edit?.id ? "Edit expense" : "Add expense"}
              className="relative z-10 w-full max-w-lg rounded-t-[24px] md:rounded-2xl shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
              style={{ background: "#fffdf9" }}
            >
              <div className="w-full pt-3 pb-1 flex justify-center md:hidden">
                <div className="w-10 h-1 rounded-full bg-[#d0c4bc]/60" />
              </div>

              <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#d0c4bc]/30 shrink-0">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#785a00] block">
                    Expense Ledger
                  </span>
                  <h2 className="text-[19px] font-bold text-[#2a2118] leading-tight" style={{ fontFamily: "inherit" }}>
                    {edit?.id ? "Edit expense" : "Add expense"}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close expense dialog"
                  onClick={() => setEdit(null)}
                  className="w-9 h-9 rounded-full bg-[#f7f3ed] flex items-center justify-center text-[#2a2118] border-0 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Category</label>
                    <select
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    >
                      {allCats.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Amount *</label>
                    <input
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40 font-semibold tabular"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0.00"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      autoFocus
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Date</label>
                    <input
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      type="date"
                      value={form.expenseDate}
                      onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Paid via</label>
                    <select
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      value={form.paymentMethod}
                      onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                    >
                      {PAYMENT_METHODS.map(([m, lbl]) => (
                        <option key={m} value={m}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Paid to</label>
                    <input
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      placeholder="Vendor, staff or payee"
                      value={form.paidTo || ""}
                      onChange={(e) => setForm({ ...form, paidTo: e.target.value })}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">
                      Reference / bill no.
                    </label>
                    <input
                      className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                      placeholder="Receipt or UTR #"
                      value={form.reference || ""}
                      onChange={(e) => setForm({ ...form, reference: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 min-w-0">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f]">Notes</label>
                  <input
                    className="input-field w-full min-w-0 h-11 rounded-xl bg-[#f7f3ed] border border-[#d0c4bc]/40"
                    placeholder="Optional details about this expense"
                    value={form.notes || ""}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              </div>

              <div
                className="flex items-center gap-3 px-5 py-3.5 border-t border-[#d0c4bc]/30 bg-[#f7f3ed]/60 shrink-0"
                style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
              >
                <button
                  type="button"
                  onClick={() => setEdit(null)}
                  className="h-11 px-5 rounded-xl bg-[#ebe8e2] text-[#2a2118] text-[13.5px] font-semibold border-0 cursor-pointer active:scale-95 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="flex-1 h-11 px-5 rounded-xl bg-[#1c140d] text-white text-[13.5px] font-bold shadow-md border-0 cursor-pointer active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? <Spinner size={14} color="#ffffff" /> : <Check size={16} className="text-[#ebc163]" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <ConfirmDialog
        isOpen={!!del}
        onClose={() => setDel(null)}
        title="Delete expense"
        message={`Delete ${del?.category} expense of ${formatCurrency(del?.amount)}?`}
        onConfirm={async () => {
          try {
            await expenseAPI.delete(del.id);
            toast.success("Deleted");
            setDel(null);
            load();
          } catch (e) {
            toast.error(getErrorMessage(e));
          }
        }}
      />
    </Page>
  );
}
