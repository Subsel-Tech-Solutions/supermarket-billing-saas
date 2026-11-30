// src/components/dashboard/Dashboard.jsx
import React, { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { IndianRupee, ShoppingBag, Package, TrendingUp, AlertTriangle, Clock, Wallet, Users, RefreshCw, Truck, Receipt, BarChart3, Check } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { reportAPI } from "../../services/api";
import { formatCurrency, formatDateTime, formatDate, formatQty, getErrorMessage, num, PAYMENT_LABELS, paymentColor, currencySymbol } from "../../utils/helpers";
import { StatCard, PageLoader, Pill, EmptyState, Breadcrumbs } from "../shared/UI";
import { useSettings } from "../../context/SettingsContext";

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="card" style={{ padding: "10px 14px", fontSize: 12.5 }}>
      <p style={{ color: "var(--text-muted)", marginBottom: 4 }}>{label}</p>
      <p style={{ color: "var(--accent-dark)", fontWeight: 600 }}>{formatCurrency(payload[0]?.value)}</p>
      <p style={{ color: "var(--text-muted)" }}>{payload[0]?.payload?.bills} bills</p>
    </div>
  );
};

const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

export default function Dashboard() {
  const { settings } = useSettings();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await reportAPI.getDashboard();
      setData(res.data.data);
      setLoadError("");
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    // Only poll while the dashboard is actually on screen. A till left open on another
    // tab overnight was otherwise making a full report query every minute.
    let t = null;
    const start = () => {
      if (!t) t = setInterval(load, 60000);
    };
    const stop = () => {
      if (t) clearInterval(t);
      t = null;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        load();
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  if (loading) return <PageLoader />;
  if (!data) {
    return (
      <div className="page-content">
        <Breadcrumbs />
        <EmptyState
          icon={AlertTriangle}
          title="Dashboard unavailable"
          description={loadError}
          action={<button className="btn-primary" onClick={load}>Try again</button>}
        />
      </div>
    );
  }

  const chartData = data.last7Days.map((d) => ({
    date: new Date(`${d.date}T00:00:00`).toLocaleDateString(settings.locale || "en-IN", { weekday: "short", day: "numeric" }),
    revenue: d.revenue,
    bills: d.count,
  }));
  const change = pct(data.today.revenue, data.yesterday.revenue);
  const sym = currencySymbol();

  return (
    <div style={{ maxWidth: 1320, margin: "0 auto" }} className="fade-in page-content tabular-nums">
      <Breadcrumbs />

      {/* 1. Header & Split Actions */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 style={{ fontSize: "clamp(24px, 5vw, 28px)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em", lineHeight: 1.2 }}>
            Dashboard
          </h1>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 3 }}>
            {new Date().toLocaleDateString(settings.locale || "en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="grid grid-cols-2 md:flex items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing}
            className="min-h-[44px] h-11 px-4 rounded-xl flex items-center justify-center gap-2 font-semibold text-[14px] active:scale-[0.98] transition-all cursor-pointer"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)", boxShadow: "var(--shadow)" }}
          >
            <RefreshCw size={16} className={refreshing ? "spin" : ""} />
            <span>Refresh</span>
          </button>
          <Link
            to="/billing"
            className="min-h-[44px] h-11 px-5 rounded-xl flex items-center justify-center gap-2 font-semibold text-[14px] active:scale-[0.98] transition-all no-underline"
            style={{ background: "var(--espresso, #2a2118)", color: "#fffdf9", boxShadow: "0 4px 12px rgba(42,33,24,0.18)" }}
          >
            <Receipt size={17} style={{ color: "var(--accent, #bf9c5a)" }} />
            <span>New bill</span>
          </Link>
        </div>
      </header>

      {loadError && (
        <div role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 14px", marginBottom: 16, borderRadius: 12, background: "var(--warning-light, rgba(217, 148, 48, 0.12))", color: "var(--text-secondary)", fontSize: 13 }}>
          <span>Could not refresh dashboard: {loadError}</span>
          <button className="btn-ghost" onClick={() => load(true)}><RefreshCw size={13} /> Try again</button>
        </div>
      )}

      {/* 2. Primary Stat Cards (2x2 on mobile, 4-col on desktop) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        {/* Today's sales */}
        <div className="p-3.5 md:p-4 rounded-2xl flex flex-col justify-between min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-[16px]" style={{ background: "rgba(var(--accent-rgb), 0.14)", color: "var(--accent-dark)" }}>
              {sym}
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: "var(--bg-sunken)", color: "var(--text-muted)" }}>DAILY</span>
          </div>
          <div>
            <p className="text-[20px] md:text-[22px] font-bold tracking-tight truncate" style={{ color: "var(--text-primary)" }}>{formatCurrency(data.today.revenue)}</p>
            <p className="text-[14px] font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>Today's sales</p>
            <p className="text-[12.5px] mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
              {data.today.bills} bills
              {change !== null && (
                <>
                  {" · "}
                  <span style={{ color: change >= 0 ? "var(--success)" : "var(--danger)", fontWeight: 600 }}>
                    {change >= 0 ? "▲" : "▼"} {Math.abs(change)}%
                  </span>{" "}
                  vs yesterday
                </>
              )}
            </p>
          </div>
        </div>

        {/* This month */}
        <div className="p-3.5 md:p-4 rounded-2xl flex flex-col justify-between min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "var(--success-light)", color: "var(--success)" }}>
              <TrendingUp size={19} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: "var(--bg-sunken)", color: "var(--text-muted)" }}>MTD</span>
          </div>
          <div>
            <p className="text-[20px] md:text-[22px] font-bold tracking-tight truncate" style={{ color: "var(--text-primary)" }}>{formatCurrency(data.month.revenue)}</p>
            <p className="text-[14px] font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>This month</p>
            <p className="text-[12.5px] mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
              {data.canSeeProfit ? `Profit ${formatCurrency(data.month.profit)} · ${data.month.bills} bills` : `${data.month.bills} bills`}
            </p>
          </div>
        </div>

        {/* Customer dues */}
        <div className="p-3.5 md:p-4 rounded-2xl flex flex-col justify-between min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "var(--danger-light)", color: "var(--danger)" }}>
              <Users size={19} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: "var(--danger-light)", color: "var(--danger)" }}>CREDIT</span>
          </div>
          <div>
            <p className="text-[20px] md:text-[22px] font-bold tracking-tight truncate" style={{ color: "var(--text-primary)" }}>{formatCurrency(data.receivable)}</p>
            <p className="text-[14px] font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>Customer dues</p>
            <p className="text-[12.5px] mt-0.5 leading-tight" style={{ color: "var(--text-muted)" }}>To collect (credit sales)</p>
          </div>
        </div>

        {/* Active products */}
        <div className="p-3.5 md:p-4 rounded-2xl flex flex-col justify-between min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "var(--info-light)", color: "var(--info)" }}>
              <Package size={19} />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: "var(--bg-sunken)", color: "var(--text-muted)" }}>STOCK</span>
          </div>
          <div>
            <p className="text-[20px] md:text-[22px] font-bold tracking-tight truncate" style={{ color: "var(--text-primary)" }}>{data.totalProducts.toLocaleString()}</p>
            <p className="text-[14px] font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>Active products</p>
            <p className="text-[12.5px] mt-0.5 leading-tight" style={{ color: "var(--text-muted)" }}>
              {num(data.counts?.lowStock)} low · {num(data.counts?.outOfStock)} out of stock
            </p>
          </div>
        </div>
      </section>

      {/* 3. Secondary Stat Cards */}
      {data.canSeeProfit && (
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          {[
            { label: "Today's gross profit", value: formatCurrency(data.today.profit) },
            { label: "Avg bill today", value: formatCurrency(data.today.avgBill) },
            { label: "Month expenses", value: formatCurrency(data.month.expenses) },
            { label: "Month net profit", value: formatCurrency(data.month.netProfit) },
            { label: "Supplier payable", value: formatCurrency(data.payable), full: true },
          ].map((item) => (
            <div
              key={item.label}
              className={`p-3 rounded-2xl flex items-center justify-between ${item.full ? "col-span-2 lg:col-span-1" : ""}`}
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}
            >
              <div className="min-w-0">
                <p className="text-[12px] font-semibold truncate" style={{ color: "var(--text-muted)" }}>{item.label}</p>
                <p className="text-[17px] font-bold mt-1 truncate" style={{ color: "var(--text-primary)" }}>{item.value}</p>
              </div>
              {item.full && (
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: "var(--bg-sunken)", color: "var(--text-muted)" }}>
                  <Truck size={17} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 4. Sales Last 7 Days + Today's Payments / Top Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 mb-3.5">
        <div className="lg:col-span-7 p-4 rounded-2xl min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>Sales — last 7 days</h2>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full" style={{ color: "var(--accent-dark)", background: "rgba(var(--accent-rgb), 0.14)" }}>
              Weekly
            </span>
          </div>
          <ResponsiveContainer width="100%" height={205}>
            <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} />
              <Tooltip content={<CustomTooltip />} cursor={{ stroke: "var(--border)", strokeWidth: 1 }} />
              <Area type="monotone" dataKey="revenue" stroke="var(--accent)" strokeWidth={2.5} fill="url(#grad)" dot={false} activeDot={{ r: 4, fill: "var(--accent)", strokeWidth: 0 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3.5">
          {/* Today's Payments */}
          <section className="p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
            <div className="flex items-center gap-2 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(var(--accent-rgb), 0.14)", color: "var(--accent-dark)" }}>
                <Wallet size={16} />
              </div>
              <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>Today's payments</h2>
            </div>
            {data.todayPayments.length === 0 ? (
              <p className="py-6 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>No sales yet today</p>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                {data.todayPayments.map((p) => (
                  <div key={p.method} className="flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: paymentColor(p.method) }} />
                      <span className="text-[14px] font-medium" style={{ color: "var(--text-primary)" }}>
                        {PAYMENT_LABELS[p.method] || p.method}
                      </span>
                    </div>
                    <span className="text-[14.5px] font-bold font-mono" style={{ color: "var(--text-primary)" }}>
                      {formatCurrency(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top Selling Items */}
          <section className="p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
            <div className="flex items-center justify-between pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(var(--accent-rgb), 0.14)", color: "var(--accent-dark)" }}>
                  <BarChart3 size={16} />
                </div>
                <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>Top selling items</h2>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ color: "var(--accent-dark)", background: "rgba(var(--accent-rgb), 0.14)" }}>
                Today
              </span>
            </div>
            {data.topToday.length === 0 ? (
              <p className="py-5 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>No items sold yet today</p>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                {data.topToday.map((t) => (
                  <div key={t.name} className="flex items-center justify-between py-2.5 gap-2">
                    <span className="text-[14px] font-medium truncate" style={{ color: "var(--text-primary)" }}>{t.name}</span>
                    <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-lg font-mono shrink-0" style={{ color: "var(--accent-dark)", background: "rgba(var(--accent-rgb), 0.14)" }}>
                      ×{formatQty(t.qty)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 5. Low Stock & Expiring within 30 days */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 mb-3.5">
        <section className="p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center justify-between pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(var(--accent-rgb), 0.18)", color: "var(--accent-dark)" }}>
                <AlertTriangle size={16} />
              </div>
              <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>
                Low stock{num(data.counts?.lowStock) > data.lowStock.length ? ` (${num(data.counts.lowStock)})` : ""}
              </h2>
            </div>
            <Link to="/stock" className="text-[12.5px] font-semibold no-underline hover:underline" style={{ color: "var(--accent-dark)" }}>
              View all
            </Link>
          </div>
          <div className="max-h-[300px] overflow-y-auto pt-2">
            {data.lowStock.length === 0 ? (
              <div className="py-6 flex flex-col items-center justify-center text-center">
                <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2" style={{ background: "var(--success-light)", color: "var(--success)" }}>
                  <Check size={19} />
                </div>
                <p className="text-[14px] font-medium" style={{ color: "var(--text-muted)" }}>All items stocked ✓</p>
              </div>
            ) : (
              data.lowStock.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium truncate" style={{ color: "var(--text-primary)" }}>{p.name}</p>
                    <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                      {p.category || "—"} · reorder at {formatQty(p.reorderLevel)}
                    </p>
                  </div>
                  <Pill tone={num(p.quantity) <= 0 ? "danger" : "warning"}>{formatQty(p.quantity, p.unit)} left</Pill>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
          <div className="flex items-center gap-2 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "var(--info-light)", color: "var(--info)" }}>
              <Clock size={16} />
            </div>
            <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>
              Expiring within {settings.expiryAlertDays || 30} days
            </h2>
          </div>
          <div className="max-h-[300px] overflow-y-auto pt-2">
            {data.expiring.length === 0 ? (
              <div className="py-6 flex flex-col items-center justify-center text-center">
                <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2" style={{ background: "var(--success-light)", color: "var(--success)" }}>
                  <Check size={19} />
                </div>
                <p className="text-[14px] font-medium" style={{ color: "var(--text-muted)" }}>Nothing expiring soon ✓</p>
              </div>
            ) : (
              data.expiring.map((p) => {
                const expired = p.expiryDate < data.todayDate;
                return (
                  <div key={p.id} className="flex items-center justify-between py-2.5 gap-2">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>{p.name}</p>
                      <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>{formatQty(p.quantity, p.unit)} in stock</p>
                    </div>
                    <Pill tone={expired ? "danger" : "warning"}>{expired ? "Expired" : formatDate(p.expiryDate)}</Pill>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* 6. Recent Bills */}
      <section className="p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
        <div className="flex items-center justify-between pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}>
              <Receipt size={16} />
            </div>
            <h2 className="text-[17px] font-bold" style={{ color: "var(--text-primary)" }}>Recent bills</h2>
          </div>
          <Link to="/transactions" className="text-[12.5px] font-semibold no-underline hover:underline" style={{ color: "var(--accent-dark)" }}>
            View all
          </Link>
        </div>

        {data.recentBills.length === 0 ? (
          <p className="py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>No transactions yet</p>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="space-y-2.5 pt-3 md:hidden">
              {data.recentBills.map((bill) => (
                <div
                  key={bill.id}
                  className="p-3 rounded-xl flex flex-col gap-1.5"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[13.5px]" style={{ color: "var(--text-primary)" }}>{bill.billNumber}</span>
                    <span className="font-mono font-bold text-[14.5px]" style={{ color: "var(--text-primary)" }}>{formatCurrency(bill.totalAmount)}</span>
                  </div>
                  <div className="text-[14px] font-medium" style={{ color: "var(--text-primary)" }}>
                    {bill.customerName || "Walk-in Customer"}
                  </div>
                  <div className="text-[12px]" style={{ color: "var(--text-muted)" }}>{formatDateTime(bill.createdAt)}</div>
                  <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold font-mono"
                      style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ background: paymentColor(bill.paymentMethod) }} />
                      {PAYMENT_LABELS[bill.paymentMethod] || bill.paymentMethod}
                    </span>
                    {num(bill.dueAmount) > 0 && <Pill tone="danger">Due</Pill>}
                    {bill.status !== "completed" && (
                      <Pill tone={bill.status === "cancelled" ? "danger" : "warning"}>{bill.status.replace("_", " ")}</Pill>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Row List */}
            <div className="hidden md:block">
              {data.recentBills.map((bill, i) => (
                <div
                  key={bill.id}
                  className="table-row-hover flex items-center justify-between py-3 px-2 gap-3"
                  style={{ borderBottom: i < data.recentBills.length - 1 ? "1px solid var(--border)" : "none" }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-2 h-2 rounded-full shrink-0" style={{ background: paymentColor(bill.paymentMethod) }} />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-mono font-semibold" style={{ color: "var(--text-primary)" }}>{bill.billNumber}</p>
                      <p className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                        {formatDateTime(bill.createdAt)}
                        {bill.customerName ? ` · ${bill.customerName}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {bill.status !== "completed" && <Pill tone={bill.status === "cancelled" ? "danger" : "warning"}>{bill.status.replace("_", " ")}</Pill>}
                    {num(bill.dueAmount) > 0 && <Pill tone="danger">Due</Pill>}
                    <span className="badge" style={{ background: "var(--bg-sunken)", color: "var(--text-secondary)", border: "1px solid var(--border)", fontSize: 11 }}>
                      {PAYMENT_LABELS[bill.paymentMethod] || bill.paymentMethod}
                    </span>
                    <p className="tabular font-mono text-[14.5px] font-bold" style={{ color: "var(--text-primary)" }}>
                      {formatCurrency(bill.totalAmount)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
