// src/components/admin/Admin.jsx — PLATFORM admin: create and manage businesses, their
// subscriptions, their logins and the platform's own branding. No till, no stock, no
// customers: those belong to a shop and are reached by opening that shop for support.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Store,
  Users,
  Plus,
  Eye,
  EyeOff,
  Settings as SettingsIcon,
  Database,
  LogIn,
  Save,
  Trash2,
  Key,
  TrendingUp,
  TrendingDown,
  CreditCard,
  IndianRupee,
  ArrowRight,
  Palette,
  BarChart3,
  Clock,
  SlidersHorizontal,
  Search,
  Check,
  CheckCircle2,
  ShieldCheck,
  BellRing,
  Mail,
  Phone,
  Calendar,
  ChevronRight,
  Info,
  Type,
  Receipt,
  Sparkles,
  RotateCcw,
  UserCheck,
  Shield,
} from "lucide-react";
import { adminAPI } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { applyTheme, isAccentTooLight } from "../../utils/theme";
import { formatCurrency, formatDate, formatDateTime, getErrorMessage, num, ROLE_LABELS, ymd } from "../../utils/helpers";
import AccountPanel from "../shared/AccountPanel";
import { Modal, Field, Grid, Toggle, Spinner, Table, Th, Td, Pill, PageLoader, EmptyState, MiniStat } from "../shared/UI";
import { AdminPageHeader, AdminStatTile, BottomSheetModal, BRAND_PRESETS } from "./AdminShared";

const emptyShop = { shopName: "", ownerEmail: "", username: "", password: "", phone: "", plan: "free", days: 30 };

// Section is driven by the URL so the sidebar links are real, bookmarkable pages.
const SECTION_TITLES = {
  "": ["Dashboard", "Overview of your platform"],
  businesses: ["Businesses", "Every business runs on its own private database"],
  subscriptions: ["Subscriptions", "Plans, renewals and what is about to lapse"],
  users: ["Users", "Every login across every business"],
  branding: ["Themes & Branding", "How the platform looks to your customers"],
  reports: ["Reports", "Growth, revenue and plan mix"],
  settings: ["Settings", "Sign-ups, trial length, plans and pricing"],
  account: ["My Account", "Your own name, phone and password"],
};

export default function Admin() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const section = (pathname.split("/admin/")[1] || "").split("/")[0];
  const [title, subtitle] = SECTION_TITLES[section] || SECTION_TITLES[""];

  const [stats, setStats] = useState(null);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState(null);

  // light=1 keeps the stats call out of every tenant database; the per-business product
  // and bill counts come from the shops list, which only the Businesses tab displays.
  const load = useCallback(async () => {
    try {
      const [s, sh] = await Promise.all([adminAPI.getStats({ light: 1 }), adminAPI.getShops()]);
      setStats(s.data.data);
      setShops(sh.data.data.shops);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => setShowCreate(true);

  const sectionBadge =
    section === "" ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fdd272]/40 text-[#785a00] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#785a00] animate-pulse" />
        Live System
      </span>
    ) : section === "subscriptions" ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ebe8e2] text-[#4d453f] text-[11px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-[#785a00]" />
        Live Ledger
      </span>
    ) : null;

  return (
    <div className="admin-console-page">
      <div className="max-w-[1400px] mx-auto">
        <AdminPageHeader title={title} subtitle={subtitle} badge={sectionBadge} onCreate={openCreate} />

        {loading ? (
          <PageLoader />
        ) : section === "" ? (
          <AdminDashboard stats={stats} shops={shops} onOpen={setSelected} onCreate={openCreate} go={navigate} />
        ) : section === "businesses" ? (
          <BusinessesView shops={shops} plans={stats?.plans} onOpen={setSelected} />
        ) : section === "subscriptions" ? (
          <Subscriptions stats={stats} shops={shops} onOpen={setSelected} />
        ) : section === "users" ? (
          <PlatformUsers />
        ) : section === "branding" ? (
          <PlatformSettings only="branding" />
        ) : section === "reports" ? (
          <AdminReports stats={stats} shops={shops} />
        ) : section === "account" ? (
          <div className="max-w-[900px]">
            <AccountPanel showSubscription={false} />
          </div>
        ) : (
          <PlatformSettings only="settings" />
        )}

        <CreateShopModal
          isOpen={showCreate}
          onClose={() => setShowCreate(false)}
          plans={stats?.plans}
          onCreated={() => {
            setShowCreate(false);
            load();
          }}
        />
        <ShopModal shopId={selected} plans={stats?.plans} onClose={() => setSelected(null)} onChanged={load} />
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Dashboard
   ══════════════════════════════════════════════════════════════════════════════ */

const STATUS_TONE = { active: "success", trial: "warning", expired: "danger", inactive: "neutral" };
const STATUS_LABEL = { active: "Active", trial: "Trial", expired: "Expired", inactive: "Inactive" };

function Delta({ value }) {
  if (value === null || value === undefined) return null;
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: up ? "var(--success)" : "var(--danger)", fontSize: 12.5, fontWeight: 600 }}>
      <Icon size={13} />
      {up ? "+" : ""}
      {value}%
    </span>
  );
}

function MetricCard({ icon: Icon, tint, label, value, delta }) {
  return (
    <div className="stat-card admin-stat-card fade-in" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          background: `rgba(${tint}, 0.14)`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
        }}
      >
        <Icon size={20} style={{ color: `rgb(${tint})` }} />
      </div>
      <div>
        <p style={{ fontSize: 12.5, color: "var(--text-secondary)", fontWeight: 500 }}>{label}</p>
        {/* Fluid so a long revenue figure shrinks to fit the card instead of overflowing */}
        <p className="tabular" style={{ fontSize: "clamp(20px, 2.1vw + 12px, 28px)", fontWeight: 700, color: "var(--text-primary)", lineHeight: 1.15, marginTop: 2 }}>
          {value}
        </p>
      </div>
      {delta !== undefined && (
        <p style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Delta value={delta} />
          vs last month
        </p>
      )}
    </div>
  );
}

function Panel({ title, action, children, pad = false }) {
  return (
    <div className="card fade-in" style={{ overflow: "hidden", minWidth: 0 }}>
      <div style={{ padding: "15px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10 }}>
        <p style={{ fontSize: 14.5, fontWeight: 600, color: "var(--text-primary)", flex: 1, minWidth: 0 }}>{title}</p>
        {action}
      </div>
      <div style={pad ? { padding: 18 } : undefined}>{children}</div>
    </div>
  );
}

function AdminDashboard({ stats, shops, onOpen, onCreate, go }) {
  if (!stats) return null;
  const g = stats.growth || {};
  const plans = Object.entries(stats.plans || {});
  const planColors = ["#ebc163", "#785a00", "#130b05", "#bf9c5a"];

  const expiring = shops
    .filter((s) => s.daysLeft !== null && s.daysLeft !== undefined && s.daysLeft >= 0 && s.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return (
    <div className="space-y-6 tabular-nums">
      {/* 2x2 Mobile / 4-col Desktop Stat Tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <AdminStatTile label="Businesses" value={stats.totalShops.toLocaleString()} icon={Store} delta={g.businesses} />
        <AdminStatTile label="Total Users" value={stats.totalUsers.toLocaleString()} icon={Users} delta={g.users} />
        <AdminStatTile label="Active Subs" value={stats.activeSubscriptions.toLocaleString()} icon={CreditCard} delta={g.subscriptions} />
        <AdminStatTile label="Mo. Revenue" value={formatCurrency(stats.monthlyRevenue)} icon={IndianRupee} delta={g.revenue} />
      </section>

      {/* Expiring Alert */}
      {expiring.length > 0 && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#bf9c5a]/50 flex items-center gap-3 flex-wrap">
          <Clock size={16} className="text-[#785a00] shrink-0" />
          <span className="text-[13.5px] text-[#1c1c18] flex-1 min-w-[180px]">
            <b>{expiring.length}</b> subscription{expiring.length === 1 ? "" : "s"} ending within 7 days
            <span className="text-[#7f756e]">
              {" "}
              — {expiring.slice(0, 3).map((s) => s.name).join(", ")}
              {expiring.length > 3 ? ` +${expiring.length - 3} more` : ""}
            </span>
          </span>
          <button
            type="button"
            onClick={() => go("/admin/subscriptions")}
            className="px-3 py-1.5 rounded-xl bg-[#f1ede7] text-[#130b05] text-[13px] font-semibold flex items-center gap-1 border-0 cursor-pointer hover:bg-[#ebe8e2]"
          >
            <span>Review</span>
            <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* Recent Businesses & Subscription Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        {/* Recent Businesses */}
        <section className="lg:col-span-7 bg-white rounded-2xl p-4 md:p-5 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.05)]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#f1ede7]">
            <div className="flex items-center gap-2">
              <Store size={19} className="text-[#785a00]" />
              <h3 className="text-[17px] font-semibold text-[#130b05] tracking-tight">Recent Businesses</h3>
            </div>
            <Link to="/admin/businesses" className="text-[13px] font-semibold text-[#785a00] hover:underline flex items-center gap-0.5 no-underline">
              <span>View All</span>
              <ChevronRight size={16} />
            </Link>
          </div>

          {!stats.recent?.length ? (
            <EmptyState icon={Store} title="No businesses yet" description="Create the first one to get started" />
          ) : (
            <div className="space-y-3">
              {stats.recent.map((s, idx) => (
                <div
                  key={s.id}
                  onClick={() => onOpen(s.id)}
                  className="bg-[#f7f3ed] hover:bg-[#f1ede7] rounded-xl p-3.5 cursor-pointer transition-colors active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl text-white flex items-center justify-center font-bold text-[16px] shrink-0 ${
                          idx % 2 === 0 ? "bg-[#2a2118]" : "bg-[#292218]"
                        }`}
                      >
                        {String(s.name || "?").trim()[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="text-[15px] font-semibold text-[#130b05] block truncate">{s.name}</span>
                        <span className="text-[12.5px] text-[#4d453f] block truncate">Owner: {s.owner}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-[#ebe8e2] text-[#130b05] text-[11px] font-bold">
                        {s.planLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#fdd272] text-[#775900] text-[11px] font-bold">
                        {STATUS_LABEL[s.status] || s.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-3 pt-2 border-t border-[#e6e2dc]/60 text-[11px] text-[#4d453f]">
                    <span className="flex items-center gap-1">
                      <Calendar size={13} />
                      Created {formatDate(s.createdAt)}
                    </span>
                    <span className="text-[#785a00] font-semibold">Store #{String(s.id).padStart(3, "0")}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Subscription Plans Breakdown */}
        <section className="lg:col-span-5 bg-white rounded-2xl p-4 md:p-5 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.05)]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#f1ede7]">
            <div className="flex items-center gap-2">
              <Sparkles size={19} className="text-[#785a00]" />
              <h3 className="text-[17px] font-semibold text-[#130b05] tracking-tight">Subscription Plans</h3>
            </div>
            <Link to="/admin/subscriptions" className="text-[13px] font-semibold text-[#785a00] hover:underline flex items-center gap-0.5 no-underline">
              <span>Manage</span>
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="space-y-3">
            {plans.map(([key, p], i) => {
              const count = stats.byPlan?.[key] || 0;
              const share = stats.totalShops ? Math.round((count / stats.totalShops) * 100) : 0;
              const barColor = planColors[i % planColors.length];
              return (
                <div key={key} className="bg-[#f7f3ed] rounded-xl p-3.5">
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <div className="min-w-0">
                      <span className="text-[14.5px] font-semibold text-[#130b05]">{p.label}</span>
                      <span className="text-[12.5px] text-[#785a00] font-semibold ml-2">
                        {p.price > 0 ? `${formatCurrency(p.price)}/mo` : `₹0 / ${stats.trialDays || 14} Days`}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-[#4d453f] shrink-0">
                      {count} {count === 1 ? "business" : "businesses"} {stats.totalShops ? `(${share}%)` : ""}
                    </span>
                  </div>
                  <div className="w-full bg-[#e6e2dc] rounded-full h-1.5 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${share}%`, background: barColor }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Quick Operations & Platform Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <section className="lg:col-span-5 space-y-2.5">
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#4d453f] px-1">Quick Operations</h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Store, label: "Create Business", sub: "Onboard register", tint: "#130b05", onClick: onCreate },
              { icon: CreditCard, label: "Manage Plans", sub: "Tiers & pricing", tint: "#785a00", onClick: () => go("/admin/subscriptions") },
              { icon: SettingsIcon, label: "Settings", sub: "System defaults", tint: "#130b05", onClick: () => go("/admin/settings") },
              { icon: BarChart3, label: "View Reports", sub: "Audit & ledger", tint: "#785a00", onClick: () => go("/admin/reports") },
            ].map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={a.onClick}
                className="bg-white rounded-2xl p-4 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.05)] flex flex-col items-start justify-between min-h-[100px] text-left border-0 cursor-pointer hover:shadow-md active:scale-[0.98] transition-all"
              >
                <div className="w-10 h-10 rounded-xl bg-[#ebe8e2] flex items-center justify-center" style={{ color: a.tint }}>
                  <a.icon size={20} />
                </div>
                <div className="mt-3">
                  <span className="text-[14.5px] font-semibold text-[#130b05] block">{a.label}</span>
                  <span className="text-[11px] font-semibold text-[#4d453f]">{a.sub}</span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white rounded-2xl p-4 md:p-5 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.05)]">
          <div className="flex items-center gap-2 mb-3">
            <SettingsIcon size={19} className="text-[#785a00]" />
            <h3 className="text-[17px] font-semibold text-[#130b05] tracking-tight">Platform Settings</h3>
          </div>
          <div className="space-y-1">
            {[
              { icon: Palette, label: "Default Theme & Colour", hint: "Applied to newly provisioned businesses", to: "/admin/branding", gold: true },
              { icon: Store, label: "Platform Name & Tagline", hint: "Shown on the sign-in page & receipts", to: "/admin/branding" },
              { icon: Users, label: "Sign-ups & Trial Length", hint: "Who can register & self-service days", to: "/admin/settings", gold: true },
              { icon: SlidersHorizontal, label: "Plans, Limits & Pricing", hint: "Max register terminals and SKU quotas", to: "/admin/settings" },
              { icon: Database, label: "Support Contact", hint: "Shown when a tenant plan expires", to: "/admin/branding", gold: true },
            ].map((row) => (
              <Link
                key={row.label}
                to={row.to}
                className="flex items-center justify-between p-2.5 rounded-xl hover:bg-[#f7f3ed] transition-colors no-underline"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg bg-[#ebe8e2] flex items-center justify-center shrink-0"
                    style={{ color: row.gold ? "#785a00" : "#130b05" }}
                  >
                    <row.icon size={17} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[14.5px] font-semibold text-[#130b05] block truncate">{row.label}</span>
                    <span className="text-[12.5px] text-[#4d453f] block truncate">{row.hint}</span>
                  </div>
                </div>
                <ChevronRight size={18} className="text-[#4d453f] shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Subscriptions
   ══════════════════════════════════════════════════════════════════════════════ */

function Subscriptions({ stats, shops, onOpen }) {
  const [filter, setFilter] = useState("expiring");
  const [sheetOpen, setSheetOpen] = useState(false);

  const groups = useMemo(() => {
    const d = (s) => (s.daysLeft === null || s.daysLeft === undefined ? Infinity : s.daysLeft);
    return {
      expiring: shops.filter((s) => s.isActive && d(s) >= 0 && d(s) <= 14).sort((a, b) => d(a) - d(b)),
      expired: shops.filter((s) => d(s) < 0).sort((a, b) => d(a) - d(b)),
      active: shops.filter((s) => s.isActive && s.subscriptionActive).sort((a, b) => d(a) - d(b)),
      inactive: shops.filter((s) => !s.isActive),
      all: shops,
    };
  }, [shops]);

  const TABS = [
    { key: "expiring", label: "Ending soon", count: groups.expiring.length, icon: Clock },
    { key: "active", label: "Active", count: groups.active.length, icon: ShieldCheck },
    { key: "expired", label: "Expired", count: groups.expired.length, icon: Clock },
    { key: "inactive", label: "Switched off", count: groups.inactive.length, icon: SlidersHorizontal },
    { key: "all", label: "All", count: groups.all.length, icon: Store },
  ];

  const activeTab = TABS.find((t) => t.key === filter) || TABS[0];

  return (
    <div className="space-y-4 tabular-nums">
      {/* Filter Status Summary Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 px-4 rounded-2xl shadow-[0_2px_8px_-2px_rgba(42,33,24,0.04)]">
        <div className="flex items-center gap-3 min-w-0">
          <SlidersHorizontal size={19} className="text-[#785a00] shrink-0" />
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-bold text-[#4d453f] uppercase tracking-wider">Filter Status</span>
            <span className="text-[15px] font-semibold text-[#130b05] truncate flex items-center gap-1.5">
              <span>{activeTab.label}</span>
              <span className="px-2 py-0.5 bg-[#ebe8e2] text-[#785a00] rounded-full text-[11px] font-bold">
                {activeTab.count}
              </span>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="min-h-[44px] px-4 py-2 bg-[#2a2118] text-white rounded-xl font-semibold text-[14px] flex items-center gap-1.5 hover:bg-[#130b05] active:scale-95 transition-transform shadow-sm border-0 cursor-pointer"
        >
          <SlidersHorizontal size={16} />
          <span>Filter</span>
        </button>
      </div>

      {/* Filter Bottom Sheet */}
      <BottomSheetModal
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filter Subscriptions"
        icon={SlidersHorizontal}
        footer={
          <button
            type="button"
            onClick={() => setSheetOpen(false)}
            className="w-full h-11 bg-[#2a2118] text-white rounded-xl font-semibold text-[15px] border-0 cursor-pointer"
          >
            Close
          </button>
        }
      >
        <div className="space-y-2">
          {TABS.map((t) => {
            const selected = filter === t.key;
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setFilter(t.key);
                  setSheetOpen(false);
                }}
                className={`w-full p-3.5 rounded-xl flex items-center justify-between transition-colors border-0 cursor-pointer ${
                  selected ? "bg-[#2a2118] text-white" : "bg-[#f7f3ed] hover:bg-[#ebe8e2] text-[#1c1c18]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon size={18} />
                  <span className="font-semibold text-[15px]">{t.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      selected ? "bg-white/20 text-white" : "bg-[#ebe8e2] text-[#785a00]"
                    }`}
                  >
                    {t.count}
                  </span>
                  {selected && <Check size={18} />}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheetModal>

      {/* Subscription Stage */}
      {groups[filter].length === 0 ? (
        <div className="bg-white rounded-2xl py-12 px-5 text-center flex flex-col items-center justify-center shadow-[0_2px_8px_-2px_rgba(42,33,24,0.04)] relative overflow-hidden">
          <div className="w-16 h-16 rounded-2xl bg-[#f7f3ed] flex items-center justify-center mb-4 shadow-sm">
            <ShieldCheck size={32} className="text-[#785a00]" />
          </div>
          <h3 className="text-[22px] font-semibold text-[#130b05] mb-1">Nothing here</h3>
          <p className="text-[14px] text-[#4d453f] max-w-[270px] leading-relaxed mx-auto">
            {filter === "expiring"
              ? "No subscription is ending in the next 14 days. Your merchant registers are fully operational."
              : "No businesses currently match this subscription status."}
          </p>
          {filter === "expiring" && (
            <div className="mt-6 w-full max-w-xs p-3.5 rounded-xl bg-[#f7f3ed] flex items-center gap-3 text-left">
              <div className="w-9 h-9 rounded-full bg-[#785a00]/10 flex items-center justify-center shrink-0">
                <BellRing size={18} className="text-[#785a00]" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[14px] font-semibold text-[#130b05] truncate">Automated Reminders</span>
                <span className="text-[12.5px] text-[#4d453f]">Active for 5-day grace alerts</span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="flex flex-col gap-3 md:hidden">
            {groups[filter].map((s) => {
              const planPrice = stats?.plans?.[s.plan]?.price ?? 0;
              return (
                <div
                  key={s.id}
                  onClick={() => onOpen(s.id)}
                  className="bg-white rounded-2xl p-4 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.04)] flex flex-col gap-3 cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-[#f1ede7] flex items-center justify-center font-bold text-[18px] text-[#130b05] shrink-0">
                        {String(s.name || "?").trim()[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="text-[16px] font-bold text-[#130b05] block truncate">{s.name}</span>
                        <span className="text-[12.5px] text-[#4d453f] block truncate font-mono">{s.dbName}</span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#f1ede7] text-[#785a00] text-[12px] font-semibold shrink-0">
                      {s.planLabel}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#f7f3ed] grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-[#4d453f] uppercase tracking-wider block">Cycle</span>
                      <span className="text-[15px] font-semibold text-[#130b05]">
                        {planPrice > 0 ? `${formatCurrency(planPrice)} / mo` : "Free"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold text-[#4d453f] uppercase tracking-wider block">Renews In</span>
                      <span
                        className={`text-[15px] font-semibold ${
                          s.daysLeft !== null && s.daysLeft < 0
                            ? "text-[#ba1a1a]"
                            : s.daysLeft !== null && s.daysLeft <= 14
                              ? "text-[#785a00]"
                              : "text-[#130b05]"
                        }`}
                      >
                        {s.daysLeft === null || s.daysLeft === undefined
                          ? "Lifetime"
                          : s.daysLeft < 0
                            ? `Expired ${-s.daysLeft}d ago`
                            : `${s.daysLeft} Days`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#4d453f]">
                      <CreditCard size={15} className="text-[#785a00]" />
                      {s.isActive ? (s.subscriptionActive ? "Subscription active" : "Renewal required") : "Switched off"}
                    </span>
                    <span className="text-[14px] font-semibold text-[#785a00] flex items-center gap-0.5">
                      <span>Manage</span>
                      <ChevronRight size={16} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <ShopTable shops={groups[filter]} onOpen={onOpen} />
          </div>
        </>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Users
   ══════════════════════════════════════════════════════════════════════════════ */

function PlatformUsers() {
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [roleModalOpen, setRoleModalOpen] = useState(false);

  useEffect(() => {
    adminAPI
      .getUsers()
      .then((r) => setUsers(r.data.data.users))
      .catch((e) => toast.error(getErrorMessage(e)));
  }, []);

  if (!users) return <PageLoader />;

  const q = search.trim().toLowerCase();
  const rows = users.filter(
    (u) => (!role || u.role === role) && (!q || [u.username, u.email, u.phone, u.shopName].some((v) => String(v || "").toLowerCase().includes(q))),
  );
  const byRole = (r) => users.filter((u) => u.role === r).length;

  const roleOptions = [
    { value: "", label: "All roles", desc: "Show all registered users", count: users.length },
    { value: "owner", label: "Owners", desc: "Business account owners", count: byRole("owner") },
    { value: "manager", label: "Managers", desc: "Branch administrators", count: byRole("manager") },
    { value: "cashier", label: "Cashiers", desc: "Counter staff", count: byRole("cashier") },
  ];
  const activeRoleLabel = roleOptions.find((r) => r.value === role)?.label || "All roles";

  return (
    <div className="space-y-4 tabular-nums">
      {/* 2x2 Mobile / 4-col Desktop Stat Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <AdminStatTile label="Total Logins" value={users.length} icon={Users} />
        <AdminStatTile label="Owners" value={byRole("owner")} icon={Shield} iconBg="rgba(255,223,156,0.5)" iconColor="#785a00" />
        <AdminStatTile label="Managers" value={byRole("manager")} icon={UserCheck} />
        <AdminStatTile label="Cashiers" value={byRole("cashier")} icon={Store} />
      </section>

      {/* Search Bar */}
      <div className="relative">
        <Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4d453f] pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, phone or business..."
          className="w-full h-12 bg-white rounded-xl pl-11 pr-4 text-[14px] text-[#130b05] placeholder:text-[#4d453f] shadow-sm border border-[#e6e2dc]/60 focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
        />
      </div>

      {/* Role Filter Trigger + Count */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setRoleModalOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-[#1c1c18] shadow-sm text-[12.5px] font-semibold hover:bg-[#f7f3ed] active:scale-95 transition-all cursor-pointer border border-[#d0c4bc]/50"
        >
          <SlidersHorizontal size={16} className="text-[#785a00]" />
          <span>Filter by Role:</span>
          <span className="font-bold text-[#130b05]">{activeRoleLabel}</span>
        </button>
        <span className="text-[12px] font-semibold text-[#4d453f]">
          {rows.length} {rows.length === 1 ? "user" : "users"}
        </span>
      </div>

      {/* Role Filter Bottom Sheet */}
      <BottomSheetModal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Filter by Role"
        icon={SlidersHorizontal}
        footer={
          <button
            type="button"
            onClick={() => setRoleModalOpen(false)}
            className="w-full h-11 bg-[#2a2118] text-white font-semibold text-[15px] rounded-xl border-0 cursor-pointer"
          >
            Done
          </button>
        }
      >
        <div className="flex flex-col gap-2">
          {roleOptions.map((opt) => {
            const selected = role === opt.value;
            return (
              <button
                key={opt.value || "all"}
                type="button"
                onClick={() => {
                  setRole(opt.value);
                  setRoleModalOpen(false);
                }}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-left transition-colors border-0 cursor-pointer ${
                  selected ? "bg-[#f7f3ed]" : "bg-white hover:bg-[#f1ede7]"
                }`}
              >
                <div className="flex flex-col">
                  <span className="text-[15px] font-semibold text-[#130b05]">{opt.label}</span>
                  <span className="text-[11.5px] text-[#4d453f]">{opt.desc}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#f1ede7] text-[#4d453f] text-[11px] font-bold">
                    {opt.count}
                  </span>
                  <CheckCircle2 size={19} className={selected ? "text-[#785a00]" : "text-transparent"} />
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheetModal>

      {/* User List */}
      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 shadow-sm">
          <EmptyState icon={Users} title="No users found" />
        </div>
      ) : (
        <>
          {/* Mobile User Cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((u) => (
              <article key={u.id} className="bg-white rounded-2xl p-4 shadow-sm flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full text-white font-bold text-[16px] flex items-center justify-center shrink-0 ${
                        u.isSuperAdmin ? "bg-[#292218]" : "bg-[#2a2118]"
                      }`}
                    >
                      {String(u.username || "?")[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[16px] font-bold text-[#130b05] block truncate">{u.username}</span>
                      <div className="flex items-center gap-1 text-[12.5px] text-[#4d453f]">
                        {u.phone ? (
                          <>
                            <Phone size={12} />
                            <span>{u.phone}</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={12} />
                            <span>{u.isSuperAdmin ? "Root Console" : "No phone"}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {!u.isActive ? (
                    <Pill tone="danger">Disabled</Pill>
                  ) : !u.shopActive ? (
                    <Pill tone="warning">Shop off</Pill>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-green-50 text-green-800 text-[11px] font-bold shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-600" />
                      Active
                    </span>
                  )}
                </div>

                <div className="bg-[#f7f3ed] rounded-xl px-3 py-2 flex items-center gap-2 text-[#4d453f]">
                  <Mail size={15} className="shrink-0" />
                  <span className="text-[13px] text-[#130b05] truncate">{u.email}</span>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f7f3ed] text-[#130b05] text-[13px] font-semibold">
                    <Store size={15} className="text-[#785a00]" />
                    <span>{u.shopName}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold ${
                      u.isSuperAdmin ? "bg-purple-100 text-purple-900" : "bg-[#ffdf9c] text-[#251a00]"
                    }`}
                  >
                    <Shield size={13} />
                    {u.isSuperAdmin ? "Platform admin" : ROLE_LABELS[u.role] || u.role}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#f1ede7] text-[#4d453f] text-[11px]">
                  <span className="flex items-center gap-1">
                    <Clock size={13} />
                    Last login {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                  </span>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl shadow-sm overflow-hidden">
            <Table minWidth={780}>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Email (login)</Th>
                  <Th>Business</Th>
                  <Th>Role</Th>
                  <Th>Last login</Th>
                  <Th align="center">Status</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="table-row-hover">
                    <Td primary>
                      <p style={{ fontWeight: 600 }}>{u.username}</p>
                      {u.phone && <p style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{u.phone}</p>}
                    </Td>
                    <Td label="Email" muted>
                      {u.email}
                    </Td>
                    <Td label="Business">{u.shopName}</Td>
                    <Td label="Role">{u.isSuperAdmin ? "Platform admin" : ROLE_LABELS[u.role] || u.role}</Td>
                    <Td label="Last login" muted>
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                    </Td>
                    <Td label="Status" align="center">
                      {!u.isActive ? <Pill tone="danger">Disabled</Pill> : !u.shopActive ? <Pill tone="warning">Shop off</Pill> : <Pill tone="success">Active</Pill>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}

      {/* Footnote */}
      <aside className="p-3.5 bg-[#f7f3ed] rounded-xl flex items-start gap-2.5 shadow-sm">
        <Info size={18} className="text-[#785a00] shrink-0 mt-0.5" />
        <p className="text-[13px] text-[#4d453f] leading-relaxed">
          Staff are added by each business owner under their own Staff page. To reset an owner's password, open the business from{" "}
          <Link to="/admin/businesses" className="text-[#785a00] font-semibold underline">
            Businesses
          </Link>
          .
        </p>
      </aside>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   Reports — plan mix, revenue and growth. Nothing about what shops sell: that is
   each business's own data and belongs on their dashboard, not here.
   ══════════════════════════════════════════════════════════════════════════════ */

function AdminReports({ stats, shops }) {
  if (!stats) return null;
  const plans = Object.entries(stats.plans || {});
  const mrrOf = (key) => (num(stats.plans[key]?.price) || 0) * (stats.byPlan?.[key] || 0);
  const totalMrr = plans.reduce((a, [k]) => a + mrrOf(k), 0);

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push({
      key,
      label: d.toLocaleDateString("en-IN", { month: "short" }),
      count: shops.filter((s) => String(s.createdAt).slice(0, 7) === key).length,
    });
  }
  const peak = Math.max(1, ...months.map((m) => m.count));

  return (
    <>
      <div className="grid-stats-sm" style={{ marginBottom: 16 }}>
        <MiniStat label="Monthly recurring revenue" value={formatCurrency(stats.monthlyRevenue)} tone="accent" />
        <MiniStat label="Annual run rate" value={formatCurrency(stats.monthlyRevenue * 12)} />
        <MiniStat label="Paying businesses" value={plans.filter(([k]) => num(stats.plans[k].price) > 0).reduce((a, [k]) => a + (stats.byPlan?.[k] || 0), 0)} />
        <MiniStat
          label="Average revenue per business"
          value={formatCurrency(stats.activeSubscriptions ? stats.monthlyRevenue / stats.activeSubscriptions : 0)}
        />
      </div>

      <div className="grid-2" style={{ gap: 16 }}>
        <Panel title="Revenue by plan" pad>
          {plans.map(([key, p]) => {
            const mrr = mrrOf(key);
            const share = totalMrr ? Math.round((mrr / totalMrr) * 100) : 0;
            return (
              <div key={key} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, marginBottom: 5 }}>
                  <span>
                    {p.label} <span style={{ color: "var(--text-muted)" }}>· {stats.byPlan?.[key] || 0}</span>
                  </span>
                  <b className="tabular">{formatCurrency(mrr)}</b>
                </div>
                <div style={{ height: 6, borderRadius: 99, background: "var(--bg-sunken)", overflow: "hidden" }}>
                  <div style={{ width: `${share}%`, height: "100%", background: "var(--accent)", borderRadius: 99 }} />
                </div>
              </div>
            );
          })}
          {totalMrr === 0 && <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No paid subscriptions yet.</p>}
        </Panel>

        <Panel title="New businesses — last 6 months" pad>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 170 }}>
            {months.map((m) => (
              <div key={m.key} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 0 }}>
                <span className="tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                  {m.count}
                </span>
                <div
                  style={{
                    width: "100%",
                    height: `${Math.max(4, (m.count / peak) * 120)}px`,
                    background: m.count ? "var(--accent)" : "var(--bg-sunken)",
                    borderRadius: "6px 6px 0 0",
                    transition: "height .3s",
                  }}
                />
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{m.label}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

function BusinessesView({ shops, plans, onOpen }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [filterOpen, setFilterOpen] = useState(false);

  const activeFilterCount = (statusFilter !== "all" ? 1 : 0) + (planFilter !== "all" ? 1 : 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = shops.filter((s) => {
      if (q && ![s.name, s.ownerEmail, s.phone, s.dbName].some((v) => String(v || "").toLowerCase().includes(q))) {
        return false;
      }
      if (statusFilter === "active" && !s.isActive) return false;
      if (statusFilter === "archived" && s.isActive) return false;
      if (planFilter !== "all" && s.plan !== planFilter) return false;
      return true;
    });
    if (sortBy === "alpha") return [...list].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    if (sortBy === "revenue") return [...list].sort((a, b) => num(b.revenue) - num(a.revenue));
    return list;
  }, [shops, search, statusFilter, planFilter, sortBy]);

  const sortLabels = { newest: "Newest", alpha: "A – Z", revenue: "Top Sales" };

  return (
    <div className="space-y-4 tabular-nums">
      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-2.5">
        <div className="relative w-full md:max-w-md">
          <Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7f756e] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search business, email, phone..."
            className="w-full h-12 pl-11 pr-11 bg-white rounded-xl text-[14px] text-[#130b05] placeholder:text-[#7f756e] shadow-sm border border-[#e6e2dc]/60 focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
          />
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label="Open filters"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#7f756e] hover:text-[#130b05] bg-transparent border-0 cursor-pointer"
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-[#2a2118] text-white text-[12px] font-semibold flex items-center gap-1.5 shadow-sm active:scale-95 transition-transform border-0 cursor-pointer"
            >
              <SlidersHorizontal size={15} className="text-[#ffdf9c]" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 bg-[#785a00] text-white rounded-full text-[10.5px] font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#f7f3ed] text-[#130b05] text-[11.5px] font-semibold border border-[#d0c4bc]/40">
              {sortLabels[sortBy]}
            </span>
          </div>
          <span className="text-[12px] font-semibold text-[#4d453f]">
            {filtered.length} {filtered.length === 1 ? "business" : "businesses"}
          </span>
        </div>
      </div>

      {/* Filter Bottom Sheet */}
      <BottomSheetModal
        isOpen={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter Businesses"
        icon={SlidersHorizontal}
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setPlanFilter("all");
                setSortBy("newest");
                setFilterOpen(false);
              }}
              className="flex-1 h-11 rounded-xl bg-[#f1ede7] text-[#1c1c18] font-semibold text-[14px] flex items-center justify-center gap-1.5 border-0 cursor-pointer"
            >
              <RotateCcw size={16} />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen(false)}
              className="flex-1 h-11 rounded-xl bg-[#130b05] text-white font-semibold text-[14px] flex items-center justify-center gap-1.5 border-0 cursor-pointer shadow-md"
            >
              <Check size={16} className="text-[#ffdf9c]" />
              <span>Apply Filters</span>
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div>
            <label className="text-[11px] font-bold tracking-widest text-[#7f756e] uppercase block mb-2">Status</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                ["all", `All (${shops.length})`],
                ["active", `Active (${shops.filter((s) => s.isActive).length})`],
                ["archived", `Off (${shops.filter((s) => !s.isActive).length})`],
              ].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`px-3 py-2 rounded-xl text-[12px] font-semibold border cursor-pointer ${
                    statusFilter === val
                      ? "border-[#130b05] bg-[#2a2118] text-white"
                      : "border-[#d0c4bc]/60 bg-[#fdf9f3] text-[#4d453f]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold tracking-widest text-[#7f756e] uppercase block mb-2">
              Subscription Plan
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPlanFilter("all")}
                className={`px-3 py-2 rounded-xl text-[12px] font-semibold border cursor-pointer ${
                  planFilter === "all"
                    ? "border-[#785a00] bg-[#785a00]/10 text-[#785a00]"
                    : "border-[#d0c4bc]/60 bg-[#fdf9f3] text-[#4d453f]"
                }`}
              >
                All Plans
              </button>
              {Object.entries(plans || {}).map(([k, p]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPlanFilter(k)}
                  className={`px-3 py-2 rounded-xl text-[12px] font-semibold border cursor-pointer ${
                    planFilter === k
                      ? "border-[#785a00] bg-[#785a00]/10 text-[#785a00]"
                      : "border-[#d0c4bc]/60 bg-[#fdf9f3] text-[#4d453f]"
                  }`}
                >
                  {p.label} ({shops.filter((s) => s.plan === k).length})
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold tracking-widest text-[#7f756e] uppercase block mb-2">Sort By</label>
            <div className="flex flex-col gap-1.5">
              {[
                ["newest", "Newest first"],
                ["alpha", "Business name (A - Z)"],
                ["revenue", "Highest sales volume"],
              ].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSortBy(val)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-left text-[13px] flex items-center justify-between border cursor-pointer ${
                    sortBy === val
                      ? "border-[#130b05]/30 bg-[#130b05]/5 text-[#130b05] font-semibold"
                      : "border-[#d0c4bc]/40 bg-[#fdf9f3] text-[#1c1c18]"
                  }`}
                >
                  <span>{lbl}</span>
                  {sortBy === val && <Check size={16} className="text-[#785a00]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheetModal>

      {/* Mobile Card Stack */}
      {!filtered.length ? (
        <div className="bg-white rounded-2xl p-6 shadow-sm">
          <EmptyState icon={Store} title="No businesses found" />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 md:hidden">
            {filtered.map((s, idx) => (
              <div
                key={s.id}
                onClick={() => onOpen(s.id)}
                className="w-full bg-white rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl text-white flex items-center justify-center font-bold text-[18px] shrink-0 ${
                        idx % 2 === 0 ? "bg-[#2a2118]" : "bg-[#120c05]"
                      }`}
                    >
                      {String(s.name || "?").trim()[0]?.toUpperCase()}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[16px] font-bold text-[#130b05] truncate">{s.name}</span>
                        <span className="text-[11px] font-mono text-[#7f756e] bg-[#f1ede7] px-2 py-0.5 rounded">
                          {s.dbName}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[#7f756e] text-[12.5px]">
                        <span className="flex items-center gap-1 truncate max-w-[200px]">
                          <Mail size={13} />
                          <span className="truncate">{s.ownerEmail}</span>
                        </span>
                        {s.phone && (
                          <span className="flex items-center gap-1">
                            <Phone size={13} />
                            <span>{s.phone}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold shrink-0 ${
                      !s.dbOk || !s.isActive
                        ? "bg-[#ffdad6] text-[#93000a]"
                        : s.subscriptionActive
                          ? "bg-[#f7f3ed] text-[#785a00]"
                          : "bg-[#ffdf9c] text-[#5b4300]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        !s.dbOk || !s.isActive ? "bg-[#ba1a1a]" : "bg-[#785a00]"
                      }`}
                    />
                    <span>{!s.dbOk ? "DB err" : !s.isActive ? "Off" : s.subscriptionActive ? "Active" : "Expired"}</span>
                  </span>
                </div>

                {/* Plan & Validity */}
                <div className="mt-3 flex items-center justify-between bg-[#f7f3ed] rounded-xl px-3 py-2 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-full bg-[#130b05]/5 text-[#130b05] text-[11px] font-bold uppercase tracking-wider shrink-0">
                      {s.planLabel}
                    </span>
                    <span className="text-[12.5px] text-[#4d453f] truncate">
                      {s.subscriptionEnds ? `Valid till ${formatDate(s.subscriptionEnds)}` : "Lifetime license"}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-bold shrink-0 ${
                      s.daysLeft !== null && s.daysLeft < 0 ? "text-[#ba1a1a]" : "text-[#785a00]"
                    }`}
                  >
                    {s.daysLeft === null || s.daysLeft === undefined
                      ? "Perpetual"
                      : s.daysLeft < 0
                        ? `Expired ${-s.daysLeft}d`
                        : `${s.daysLeft} days left`}
                  </span>
                </div>

                {/* Quick Metrics */}
                <div className="mt-3 pt-3 border-t border-[#f1ede7] grid grid-cols-3 gap-2 text-center">
                  <div>
                    <span className="text-[10.5px] font-bold tracking-wider text-[#7f756e] uppercase block">Users</span>
                    <span className="text-[16px] font-bold text-[#130b05]">{s.users}</span>
                  </div>
                  <div className="bg-[#f7f3ed]/60 rounded-lg py-0.5">
                    <span className="text-[10.5px] font-bold tracking-wider text-[#7f756e] uppercase block">Products</span>
                    <span className="text-[16px] font-bold text-[#130b05]">{s.products}</span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-bold tracking-wider text-[#7f756e] uppercase block">Sales</span>
                    <span className="text-[16px] font-bold text-[#130b05] block">{formatCurrency(s.revenue)}</span>
                    <span className="text-[10.5px] text-[#7f756e]">{s.bills} bills</span>
                  </div>
                </div>

                {/* Action Strip */}
                <div className="mt-3 pt-2 border-t border-[#f1ede7] flex items-center justify-between text-[#785a00]">
                  <span className="text-[12.5px] font-semibold flex items-center gap-1">
                    <span>Manage merchant</span>
                    <ArrowRight size={15} />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-8 h-8 rounded-lg bg-[#f1ede7] flex items-center justify-center text-[#1c1c18]">
                      <Key size={15} />
                    </span>
                    <span className="w-8 h-8 rounded-lg bg-[#f1ede7] flex items-center justify-center text-[#1c1c18]">
                      <SettingsIcon size={15} />
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <ShopTable shops={filtered} onOpen={onOpen} />
          </div>
        </>
      )}
    </div>
  );
}

function ShopTable({ shops, onOpen, compact }) {
  if (!shops.length)
    return (
      <div className="card">
        <EmptyState icon={Store} title="No businesses found" />
      </div>
    );
  return (
    <div className={compact ? "" : "card"} style={{ overflow: "hidden" }}>
      <Table minWidth={860}>
        <thead>
          <tr>
            <Th>Business</Th>
            <Th>Owner</Th>
            <Th>Plan</Th>
            <Th>Valid till</Th>
            <Th align="right">Users</Th>
            <Th align="right">Products</Th>
            <Th align="right">Sales</Th>
            <Th align="center">Status</Th>
          </tr>
        </thead>
        <tbody>
          {shops.map((s) => (
            <tr key={s.id} className="table-row-hover" style={{ cursor: "pointer" }} onClick={() => onOpen(s.id)}>
              <Td primary>
                <p style={{ fontWeight: 600 }}>{s.name}</p>
                <p style={{ fontSize: 11.5, color: "var(--text-muted)", fontFamily: "JetBrains Mono, monospace" }}>{s.dbName}</p>
              </Td>
              <Td label="Owner" muted>
                {s.ownerEmail}
                {s.phone && <div style={{ fontSize: 11.5 }}>{s.phone}</div>}
              </Td>
              <Td label="Plan">{s.planLabel}</Td>
              <Td label="Valid till" muted>
                {s.subscriptionEnds ? formatDate(s.subscriptionEnds) : "Lifetime"}
                {s.daysLeft !== null && (
                  <div style={{ fontSize: 11.5, color: s.daysLeft < 0 ? "var(--danger)" : s.daysLeft <= 7 ? "var(--accent-dark)" : "var(--text-muted)" }}>
                    {s.daysLeft < 0 ? `Expired ${-s.daysLeft}d ago` : `${s.daysLeft} days left`}
                  </div>
                )}
              </Td>
              <Td label="Users" align="right" mono>
                {s.users}
              </Td>
              <Td label="Products" align="right" mono>
                {s.products}
              </Td>
              <Td label="Sales" align="right" mono>
                {formatCurrency(s.revenue)}
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.bills} bills</div>
              </Td>
              <Td label="Status" align="center">
                {!s.dbOk ? (
                  <Pill tone="danger">DB error</Pill>
                ) : !s.isActive ? (
                  <Pill tone="danger">Inactive</Pill>
                ) : s.subscriptionActive ? (
                  <Pill tone="success">Active</Pill>
                ) : (
                  <Pill tone="warning">Expired</Pill>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function CreateShopModal({ isOpen, onClose, onCreated, plans }) {
  const [form, setForm] = useState(emptyShop);
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (isOpen) setForm(emptyShop);
  }, [isOpen]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async () => {
    if (!form.shopName || !form.ownerEmail || !form.password) return toast.error("Business name, owner email and password are required");
    setSaving(true);
    try {
      const r = await adminAPI.createShop(form);
      toast.success(`Created — database ${r.data.data.dbName}`);
      onCreated();
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New business" maxWidth={520}>
      <Grid cols={2}>
        <Field label="Business name" required span={2}>
          <input className="input-field" value={form.shopName} onChange={(e) => set("shopName", e.target.value)} placeholder="e.g. Krish Mart" />
        </Field>
        <Field label="Owner name">
          <input className="input-field" value={form.username} onChange={(e) => set("username", e.target.value)} />
        </Field>
        <Field label="Phone">
          <input className="input-field" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Owner email (login)" required>
          <input className="input-field" type="email" value={form.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} />
        </Field>
        <Field label="Password" required>
          <div style={{ position: "relative" }}>
            <input className="input-field" type={showPass ? "text" : "password"} value={form.password} onChange={(e) => set("password", e.target.value)} style={{ paddingRight: 38 }} />
            <button
              type="button"
              onClick={() => setShowPass(!showPass)}
              style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", display: "flex" }}
            >
              {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </Field>
        <Field label="Plan">
          <select className="input-field" value={form.plan} onChange={(e) => set("plan", e.target.value)}>
            {Object.entries(plans || { free: { label: "Free" } }).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Valid for (days)">
          <input className="input-field" type="number" min={1} value={form.days} onChange={(e) => set("days", e.target.value)} />
        </Field>
      </Grid>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12 }}>A new private MySQL database is created automatically for this business.</p>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={onClose}>
          Cancel
        </button>
        <button className="btn-primary" style={{ flex: 1, justifyContent: "center" }} onClick={submit} disabled={saving}>
          {saving ? <Spinner size={13} color="var(--bg)" /> : <Plus size={14} />} Create
        </button>
      </div>
    </Modal>
  );
}

function ShopModal({ shopId, onClose, onChanged, plans }) {
  const { loginWithSession, shop: myShop } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmName, setConfirmName] = useState("");

  useEffect(() => {
    if (!shopId) return;
    setData(null);
    setNewPass("");
    setConfirmName("");
    adminAPI
      .getShop(shopId)
      .then((r) => {
        setData(r.data.data);
        const s = r.data.data.shop;
        setForm({
          name: s.name,
          phone: s.phone || "",
          plan: s.plan,
          subscriptionEnds: s.subscriptionEnds ? ymd(new Date(s.subscriptionEnds)) : "",
          notes: s.notes || "",
          isActive: s.isActive,
        });
      })
      .catch((e) => toast.error(getErrorMessage(e)));
  }, [shopId]);

  const run = async (key, fn, msg) => {
    setBusy(key);
    try {
      const r = await fn();
      toast.success(msg || r?.data?.message || "Done");
      onChanged();
      return r;
    } catch (e) {
      toast.error(getErrorMessage(e));
      return null;
    } finally {
      setBusy("");
    }
  };

  const save = () =>
    run("save", () => adminAPI.updateShop(shopId, { ...form, subscriptionEnds: form.subscriptionEnds ? `${form.subscriptionEnds}T23:59:59` : null })).then((r) => {
      if (r) setData((d) => ({ ...d, shop: r.data.data.shop }));
    });
  const extend = (days) =>
    run("extend", () => adminAPI.updateShop(shopId, { extendDays: days }), `Extended by ${days} days`).then((r) => {
      if (r) {
        setData((d) => ({ ...d, shop: r.data.data.shop }));
        setForm((f) => ({ ...f, subscriptionEnds: ymd(new Date(r.data.data.shop.subscriptionEnds)) }));
      }
    });

  const s = data?.shop;
  const own = s && myShop && s.id === myShop.id;
  const selectedPlan = plans?.[form.plan];
  const overUserLimit = selectedPlan?.maxUsers > 0 && (data?.users?.length || 0) > selectedPlan.maxUsers;
  const overProductLimit = selectedPlan?.maxProducts > 0 && (s?.products || 0) > selectedPlan.maxProducts;
  return (
    <Modal isOpen={!!shopId} onClose={onClose} title={s ? s.name : "Business"} maxWidth={720}>
      {!data ? (
        <PageLoader />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="grid-4" style={{ gap: 10 }}>
            <MiniStat label="Products" value={s.products} />
            <MiniStat label="Bills" value={s.bills} />
            <MiniStat label="Customers" value={s.customers} />
            <MiniStat label="Sales" value={formatCurrency(s.revenue)} />
          </div>
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <Database size={13} /> Database: <code>{s.dbName}</code> · Created {formatDate(s.createdAt)}
          </p>

          <Grid cols={2}>
            <Field label="Business name">
              <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Plan">
              <select className="input-field" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                {Object.entries(plans || {}).map(([k, p]) => (
                  <option key={k} value={k}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Valid till (empty = lifetime)">
              <input className="input-field" type="date" value={form.subscriptionEnds} onChange={(e) => setForm({ ...form, subscriptionEnds: e.target.value })} />
            </Field>
            <Field label="Admin notes" span={2}>
              <textarea className="input-field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Payment received, contact person…" />
            </Field>
          </Grid>
          {(overUserLimit || overProductLimit) && (
            <div role="status" style={{ padding: "11px 14px", borderRadius: 8, background: "var(--warning-light, rgba(217, 148, 48, 0.12))", color: "var(--text-primary)", fontSize: 12.5 }}>
              <strong>Selected plan is below current usage.</strong> Existing records will be kept. This shop will need to remove{" "}
              {[
                overUserLimit && `${data.users.length - selectedPlan.maxUsers} user${data.users.length - selectedPlan.maxUsers === 1 ? "" : "s"}`,
                overProductLimit && `${s.products - selectedPlan.maxProducts} product${s.products - selectedPlan.maxProducts === 1 ? "" : "s"}`,
              ].filter(Boolean).join(" and ")}{" "}
              before it can add users/products or restore archived products.
            </div>
          )}
          {!own && <Toggle label="Business is active" description="Inactive businesses cannot log in" checked={!!form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn-primary" onClick={save} disabled={busy === "save"}>
              {busy === "save" ? <Spinner size={13} color="var(--bg)" /> : <Save size={13} />} Save
            </button>
            {[30, 90, 365].map((d) => (
              <button key={d} className="btn-ghost" onClick={() => extend(d)} disabled={busy === "extend"}>
                +{d} days
              </button>
            ))}
          </div>

          <div className="card-sunken" style={{ padding: 14 }}>
            <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Users ({data.users.length})</p>
            {data.users.map((u) => (
              <div key={u.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, padding: "5px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                <span>
                  {u.username} <span style={{ color: "var(--text-muted)" }}>· {u.email}</span>
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  {u.isSuperAdmin ? "Platform admin" : ROLE_LABELS[u.role]} {u.isActive ? "" : "(disabled)"}
                </span>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <input className="input-field" type="text" placeholder="New owner password" value={newPass} onChange={(e) => setNewPass(e.target.value)} style={{ maxWidth: 240 }} />
              <button
                className="btn-ghost"
                disabled={newPass.length < 6 || busy === "pw"}
                onClick={() => run("pw", () => adminAPI.resetPassword(shopId, { newPassword: newPass })).then(() => setNewPass(""))}
              >
                <Key size={13} /> Reset owner password
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!own && (
              <button
                className="btn-ghost"
                disabled={busy === "login"}
                onClick={async () => {
                  setBusy("login");
                  try {
                    const r = await adminAPI.loginAs(shopId);
                    loginWithSession(r.data.data);
                  } catch (e) {
                    toast.error(getErrorMessage(e));
                    setBusy("");
                  }
                }}
              >
                <LogIn size={13} /> Open this shop
              </button>
            )}
            <button className="btn-ghost" onClick={() => run("repair", () => adminAPI.repairDb(shopId))} disabled={busy === "repair"}>
              <Database size={13} /> Verify database
            </button>
          </div>

          {!own && (
            <div style={{ border: "1px solid var(--danger)", borderRadius: 12, padding: 14 }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: "var(--danger)" }}>Delete business permanently</p>
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "4px 0 10px" }}>
                Drops database <code>{s.dbName}</code> with all products, bills and customers. This cannot be undone. Type <b>{s.name}</b> to confirm.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input className="input-field" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={s.name} style={{ maxWidth: 260 }} />
                <button
                  className="btn-danger"
                  disabled={confirmName !== s.name || busy === "delete"}
                  onClick={() =>
                    run("delete", () => adminAPI.deleteShop(shopId, confirmName)).then((r) => {
                      if (r) onClose();
                    })
                  }
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * Platform-wide configuration, split across two sidebar entries:
 *   only="branding"  → how the platform looks (name, support contact, defaults for new shops)
 *   only="settings"  → how it is sold (sign-ups, trial, plans and limits)
 * Both post to the same endpoint; `only` just chooses which cards to show.
 */
function PlatformSettings({ only = "settings" }) {
  const { setPlatform } = useSettings();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const showBranding = only === "branding";
  const showSelling = only === "settings";
  useEffect(() => {
    adminAPI
      .getSettings()
      .then((r) => setForm(r.data.data.settings))
      .catch((e) => toast.error(getErrorMessage(e)));
  }, []);
  if (!form) return <PageLoader />;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setPlan = (key, field, value) => setForm((f) => ({ ...f, plans: { ...f.plans, [key]: { ...f.plans[key], [field]: value } } }));

  const save = async () => {
    setSaving(true);
    try {
      const r = await adminAPI.updateSettings(form);
      setForm(r.data.data.settings);
      setPlatform((p) => ({ ...p, ...r.data.data.settings }));
      applyTheme({ themeMode: "light", accentColor: r.data.data.settings.defaultAccentColor });
      toast.success("Platform settings saved");
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const activePreset = BRAND_PRESETS.find((p) => p.hex.toLowerCase() === String(form.defaultAccentColor || "").toLowerCase());
  const uiFontFamily = form.uiFont || "Inter";
  const receiptFontLabel = form.receiptFont || "Printer Native Font A";
  const tabularOn = form.enforceTabularNums !== false;

  return (
    <div className="max-w-[920px] space-y-5">
      {/* Intro Callout Banner */}
      <div className="p-4 rounded-2xl bg-[#f7f3ed] shadow-sm flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-[#785a00]/10 flex items-center justify-center text-[#785a00] shrink-0 mt-0.5">
          <Info size={18} />
        </div>
        <p className="text-[13px] text-[#4d453f] leading-relaxed">
          {showBranding
            ? "How the platform presents itself. Each business can still set its own name, logo and colours — these are the defaults a new business starts with."
            : "How the platform is sold: who may create a business, how long the trial runs, and what each plan allows."}
        </p>
      </div>

      {showBranding && (
        <>
          {/* Platform Identity Form Card */}
          <section className="bg-white rounded-2xl p-5 shadow-[0_2px_12px_-2px_rgba(42,33,24,0.06)] space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[18px] font-semibold text-[#130b05] tracking-tight">Platform identity</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebe8e2] text-[11px] font-bold text-[#4d453f]">
                Default Config
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="platform-name">
                  Platform name <span className="text-[12.5px] font-normal text-[#4d453f]">(login page &amp; title)</span>
                </label>
                <input
                  id="platform-name"
                  type="text"
                  value={form.platformName || ""}
                  onChange={(e) => set("platformName", e.target.value)}
                  className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="platform-tagline">
                  Tagline
                </label>
                <input
                  id="platform-tagline"
                  type="text"
                  value={form.tagline || ""}
                  onChange={(e) => set("tagline", e.target.value)}
                  className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="support-phone">
                  Support phone
                </label>
                <div className="relative flex items-center">
                  <Phone size={18} className="absolute left-3.5 text-[#7f756e] pointer-events-none" />
                  <input
                    id="support-phone"
                    type="tel"
                    placeholder="e.g. +91 98765 43210"
                    value={form.supportPhone || ""}
                    onChange={(e) => set("supportPhone", e.target.value)}
                    className="w-full h-12 pl-10 pr-3.5 bg-[#f7f3ed] text-[#130b05] placeholder:text-[#7f756e] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="support-email">
                  Support email
                </label>
                <div className="relative flex items-center">
                  <Mail size={18} className="absolute left-3.5 text-[#7f756e] pointer-events-none" />
                  <input
                    id="support-email"
                    type="email"
                    placeholder="e.g. support@supermartpos.com"
                    value={form.supportEmail || ""}
                    onChange={(e) => set("supportEmail", e.target.value)}
                    className="w-full h-12 pl-10 pr-3.5 bg-[#f7f3ed] text-[#130b05] placeholder:text-[#7f756e] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="default-theme">
                  Default theme for new shops
                </label>
                <select
                  id="default-theme"
                  value={form.defaultThemeMode || "light"}
                  onChange={(e) => set("defaultThemeMode", e.target.value)}
                  className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">Follow device</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="currency-symbol">
                  Default currency symbol
                </label>
                <input
                  id="currency-symbol"
                  type="text"
                  maxLength={4}
                  value={form.currencySymbol || "₹"}
                  onChange={(e) => set("currencySymbol", e.target.value)}
                  className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[16px] font-mono font-bold tracking-widest border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                />
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="block text-[14px] font-semibold text-[#130b05]">
                  Default brand colour for new shops
                </label>
                <div className="w-full h-12 px-3.5 bg-[#f7f3ed] rounded-xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="color"
                      aria-label="Choose default brand colour"
                      value={form.defaultAccentColor || "#bf9c5a"}
                      onChange={(e) => set("defaultAccentColor", e.target.value)}
                      className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer p-0"
                    />
                    <code className="text-[14px] font-mono font-semibold text-[#130b05] tracking-wider">
                      {form.defaultAccentColor}
                    </code>
                    {activePreset && (
                      <span className="px-2 py-0.5 rounded-full bg-[#ffdf9c] text-[#251a00] text-[11px] font-bold">
                        {activePreset.label}
                      </span>
                    )}
                  </div>
                  <Palette size={18} className="text-[#4d453f] shrink-0" />
                </div>
                <div className="pt-1 flex items-center gap-2.5 flex-wrap">
                  <span className="text-[11px] font-bold text-[#7f756e]">Quick Select:</span>
                  {BRAND_PRESETS.map((preset) => {
                    const isSelected = String(form.defaultAccentColor || "").toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.label}
                        onClick={() => set("defaultAccentColor", preset.hex)}
                        className={`w-6 h-6 rounded-full border-0 cursor-pointer transition-transform ${
                          isSelected ? "ring-2 ring-offset-2 ring-[#130b05]" : "hover:scale-110"
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    );
                  })}
                </div>
                {isAccentTooLight(form.defaultAccentColor) && (
                  <p className="text-[12px] text-[#ba1a1a] mt-1">
                    Too light — buttons and links in this colour will be hard to see. Pick a deeper shade.
                  </p>
                )}
              </div>
            </div>

            {/* Typography & Font System */}
            <div className="pt-4 space-y-4 border-t border-[#e6e2dc]/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Type size={19} className="text-[#785a00]" />
                  <span className="text-[15px] font-semibold text-[#130b05]">Typography &amp; Font System</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#fdd272]/40 text-[#775900] text-[11px] font-bold">
                  POS &amp; Print
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="ui-font-select">
                    POS Software UI Font
                  </label>
                  <select
                    id="ui-font-select"
                    value={uiFontFamily}
                    onChange={(e) => set("uiFont", e.target.value)}
                    className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                  >
                    <option value="Inter">Inter (Modern &amp; Crisp)</option>
                    <option value="Roboto">Roboto (Clean &amp; Legible)</option>
                    <option value="Poppins">Poppins (Clear Touchscreen)</option>
                    <option value="Open Sans">Open Sans (High Readability)</option>
                  </select>
                  <p className="text-[11px] text-[#4d453f]">
                    Applies <code className="font-mono text-[#130b05] font-semibold">tabular-nums</code> for non-jitter price updates.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[14px] font-semibold text-[#130b05]" htmlFor="receipt-font-select">
                    Receipt / Thermal Print Font
                  </label>
                  <select
                    id="receipt-font-select"
                    value={receiptFontLabel}
                    onChange={(e) => set("receiptFont", e.target.value)}
                    className="w-full h-12 px-3.5 bg-[#f7f3ed] text-[#130b05] rounded-xl text-[14px] border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                  >
                    <option value="Printer Native Font A">Printer Native Font A (ESC/POS High Speed)</option>
                    <option value="JetBrains Mono">JetBrains Mono (PDF/HTML Clean)</option>
                    <option value="Roboto Mono">Roboto Mono (Thermal Web Print)</option>
                    <option value="Courier Prime">Courier Prime (Standard Monospace)</option>
                  </select>
                  <p className="text-[11px] text-[#4d453f]">
                    Ensures straight columnar alignment on receipts and bill PDFs.
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-3 cursor-pointer p-3 bg-[#f7f3ed] rounded-xl">
                <input
                  type="checkbox"
                  checked={tabularOn}
                  onChange={(e) => set("enforceTabularNums", e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#785a00] cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-[14px] font-semibold text-[#130b05] block leading-snug">
                    Enforce tabular numbers (<code className="font-mono text-[12px] bg-[#e6e2dc]/60 px-1 py-0.5 rounded">tabular-nums</code>) across POS billing screens
                  </span>
                  <span className="text-[11.5px] text-[#4d453f] block">
                    Stabilizes digit widths during rapid barcode scanning and real-time total updates.
                  </span>
                </div>
              </label>
            </div>

            <button
              type="button"
              onClick={save}
              disabled={saving}
              className={`w-full h-12 rounded-xl text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all border-0 cursor-pointer ${
                savedFlash ? "bg-[#785a00]" : "bg-[#2a2118] hover:bg-[#130b05]"
              }`}
            >
              {saving ? <Spinner size={15} color="#ffffff" /> : savedFlash ? <CheckCircle2 size={18} /> : <Save size={18} />}
              <span>{savedFlash ? "Settings Saved" : "Save platform settings"}</span>
            </button>
          </section>

          {/* Live Receipt & POS Typography Preview */}
          <section className="bg-white rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye size={19} className="text-[#785a00]" />
                <span className="text-[15px] font-semibold text-[#130b05]">Receipt &amp; POS Typography Preview</span>
              </div>
              <span className="text-[11px] text-[#785a00] font-bold uppercase tracking-wider">Live Sample</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className="p-4 rounded-xl bg-[#f7f3ed] flex flex-col items-center justify-center text-center space-y-1"
                style={{ fontFamily: `"${uiFontFamily}", sans-serif` }}
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white mb-1 shadow-sm"
                  style={{ backgroundColor: form.defaultAccentColor || "#bf9c5a" }}
                >
                  <Store size={20} />
                </div>
                <span className="text-[18px] font-semibold text-[#130b05]">
                  {form.platformName || "SuperMart POS"}
                </span>
                <p className="text-[13px] text-[#4d453f] italic">
                  {form.tagline || "A premium operating system for modern retail."}
                </p>
                <div className="pt-2 flex items-center flex-wrap justify-center gap-2 text-[11px] text-[#4d453f]">
                  <span className={`font-mono font-semibold text-[#130b05] ${tabularOn ? "tabular-nums" : ""}`}>
                    {form.currencySymbol || "₹"} 1,450.00
                  </span>
                  <span className="w-1 h-1 rounded-full bg-[#7f756e]" />
                  <span className="text-[#785a00] font-semibold">Terminal #01 Active</span>
                  <span className="bg-[#ebe8e2] px-1.5 py-0.5 rounded font-semibold">{uiFontFamily} UI</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#f7f3ed] border border-[#e6e2dc] space-y-2">
                <div className="flex items-center justify-between border-b border-dashed border-[#d0c4bc] pb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Receipt size={15} className="text-[#785a00]" />
                    <span className="text-[11px] uppercase tracking-wider font-bold text-[#130b05]">
                      Thermal Print Simulation
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#785a00]">{receiptFontLabel}</span>
                </div>
                <div
                  className={`font-mono text-[12px] leading-relaxed text-[#1c1c18] space-y-1 bg-white p-2.5 rounded-lg border border-[#e6e2dc]/60 ${
                    tabularOn ? "tabular-nums" : ""
                  }`}
                >
                  <div className="flex justify-between text-[#7f756e] font-semibold text-[11px] border-b border-[#ebe8e2] pb-1">
                    <span>ITEM</span>
                    <div className="flex gap-3">
                      <span className="w-7 text-right">QTY</span>
                      <span className="w-14 text-right">PRICE</span>
                      <span className="w-14 text-right">TOTAL</span>
                    </div>
                  </div>
                  {[
                    ["Cold Brew 250ml", "2", "220.00", "440.00"],
                    ["Almond Croissant", "1", "280.00", "280.00"],
                    ["Artisan Roast 500g", "1", "730.00", "730.00"],
                  ].map(([name, qty, price, total]) => (
                    <div key={name} className="flex justify-between">
                      <span className="truncate max-w-[120px]">{name}</span>
                      <div className="flex gap-3 font-medium text-[#130b05]">
                        <span className="w-7 text-right">{qty}</span>
                        <span className="w-14 text-right">{price}</span>
                        <span className="w-14 text-right">{total}</span>
                      </div>
                    </div>
                  ))}
                  <div className="border-t border-dashed border-[#d0c4bc] pt-1.5 flex justify-between font-bold text-[#130b05] text-[13px]">
                    <span>NET TOTAL DUE</span>
                    <span>{form.currencySymbol || "₹"} 1,450.00</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {showSelling && (
        <>
          <section className="bg-white rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-[18px] font-semibold text-[#130b05]">Signups &amp; trial</h3>
              <p className="text-[12.5px] text-[#4d453f] mt-0.5">
                Control self-service registration and tenant database quotas
              </p>
            </div>
            <Toggle
              label="Allow public signups"
              description="When off, only you or invite-code holders can create businesses"
              checked={!!form.allowSignup}
              onChange={(v) => set("allowSignup", v)}
            />
            <Grid cols={3} style={{ marginTop: 10 }}>
              <Field label="Free trial days">
                <input
                  className="input-field"
                  type="number"
                  min={1}
                  max={365}
                  value={form.trialDays}
                  onChange={(e) => set("trialDays", e.target.value)}
                />
              </Field>
              <Field label="Signup invite code (optional)" hint="Allows signups even when public registration is OFF">
                <input
                  className="input-field"
                  placeholder="e.g. VIP2026"
                  value={form.signupInviteCode || ""}
                  onChange={(e) => set("signupInviteCode", e.target.value)}
                />
              </Field>
              <Field label="Max business DBs (quota cap)" hint="Prevents DoS & connection exhaustion">
                <input
                  className="input-field"
                  type="number"
                  min={1}
                  max={1000}
                  value={form.maxTenants || 100}
                  onChange={(e) => set("maxTenants", e.target.value)}
                />
              </Field>
            </Grid>
          </section>

          <section className="bg-white rounded-2xl p-5 shadow-sm space-y-3">
            <div>
              <h3 className="text-[18px] font-semibold text-[#130b05]">Plans</h3>
              <p className="text-[12.5px] text-[#4d453f] mt-0.5">0 = unlimited</p>
            </div>
            <Table minWidth={560}>
              <thead>
                <tr>
                  <Th>Key</Th>
                  <Th>Label</Th>
                  <Th>Price / month</Th>
                  <Th>Max users</Th>
                  <Th>Max products</Th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(form.plans).map(([k, p]) => (
                  <tr key={k}>
                    <Td primary mono>{k}</Td>
                    <Td label="Label">
                      <input className="input-field" value={p.label} onChange={(e) => setPlan(k, "label", e.target.value)} />
                    </Td>
                    <Td label="Price / month">
                      <input className="input-field" type="number" min={0} value={p.price} onChange={(e) => setPlan(k, "price", e.target.value)} />
                    </Td>
                    <Td label="Max users">
                      <input className="input-field" type="number" min={0} value={p.maxUsers} onChange={(e) => setPlan(k, "maxUsers", e.target.value)} />
                    </Td>
                    <Td label="Max products">
                      <input className="input-field" type="number" min={0} value={p.maxProducts} onChange={(e) => setPlan(k, "maxProducts", e.target.value)} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="text-[12.5px] text-[#4d453f]">
              Lowering a plan limit takes effect immediately for every shop on that plan. Existing users and products are kept; over-limit shops cannot add users/products or restore archived products until they are within the new limits.
            </p>
          </section>

          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="w-full md:w-auto px-6 h-12 rounded-xl bg-[#2a2118] text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm hover:bg-[#130b05] active:scale-[0.98] transition-all border-0 cursor-pointer"
          >
            {saving ? <Spinner size={14} color="#ffffff" /> : <Save size={16} />}
            <span>Save platform settings</span>
          </button>
        </>
      )}
    </div>
  );
}
