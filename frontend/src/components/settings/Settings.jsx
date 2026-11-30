// src/components/settings/Settings.jsx — the business owner configures EVERYTHING here
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import toast from "react-hot-toast";
import {
  Store,
  Palette,
  Receipt,
  Percent,
  Package,
  Gift,
  User,
  Save,
  Sun,
  Moon,
  Monitor,
  Upload,
  Trash2,
  RotateCcw,
  Printer,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  SlidersHorizontal,
  LayoutGrid,
  Wallet,
  Layers,
  ShieldCheck,
  Globe,
  Info,
  Sparkles,
} from "lucide-react";
import { useSettings } from "../../context/SettingsContext";
import { isAccentTooLight } from "../../utils/theme";
import { useAuth } from "../../context/AuthContext";
import { settingsAPI } from "../../services/api";
import { getErrorMessage } from "../../utils/helpers";
import { printReceipt } from "../../utils/receipt";
import AccountPanel from "../shared/AccountPanel";
import { Page, Tabs, Field, Grid, Toggle, Spinner } from "../shared/UI";

const ACCENTS = ["#bf9c5a", "#c0673f", "#b0445a", "#7a4fb5", "#3f6fb5", "#2f8c86", "#4c8a4a", "#8a7a2a", "#3d3d3d", "#d4a017"];
const PAYMENT_OPTIONS = [
  ["cash", "Cash"],
  ["upi", "UPI"],
  ["card", "Card"],
  ["credit", "Credit (Due)"],
  ["wallet", "Wallet"],
  ["cheque", "Cheque"],
  ["other", "Other"],
];

const Section = ({ icon: Icon, title, description, badge, children }) => (
  <section
    className="rounded-2xl p-4 sm:p-5 mb-4"
    style={{
      background: "var(--bg-card)",
      border: "1px solid var(--border)",
      boxShadow: "var(--shadow)",
    }}
  >
    <div
      className="flex items-start justify-between gap-3 pb-3"
      style={{ borderBottom: "1px solid var(--border)" }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {Icon && (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
            style={{ background: "var(--bg-sunken)", color: "var(--accent-dark)" }}
          >
            <Icon size={17} />
          </div>
        )}
        <div className="min-w-0">
          <h2
            className="text-[16px] sm:text-[17px] font-semibold leading-snug"
            style={{ fontFamily: "inherit", color: "var(--text-primary)" }}
          >
            {title}
          </h2>
          {description && (
            <p className="text-[12px] leading-snug mt-0.5" style={{ color: "var(--text-muted)" }}>
              {description}
            </p>
          )}
        </div>
      </div>
      {badge && (
        <span
          className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider shrink-0"
          style={{
            background: "var(--accent-light)",
            color: "var(--accent-dark)",
            whiteSpace: "nowrap",
            overflowWrap: "normal",
          }}
        >
          {badge}
        </span>
      )}
    </div>
    <div className="pt-4">{children}</div>
  </section>
);

const ToggleList = ({ children }) => (
  <div
    className="rounded-xl px-3.5 py-1 flex flex-col"
    style={{
      background: "var(--bg-secondary)",
      border: "1px solid var(--border)",
    }}
  >
    {React.Children.toArray(children)
      .filter(Boolean)
      .map((child, i) => (
        <div
          key={i}
          style={{
            borderTop: i > 0 ? "1px solid var(--border)" : "none",
            paddingTop: 2,
            paddingBottom: 2,
          }}
        >
          {child}
        </div>
      ))}
  </div>
);

// Resize an uploaded logo to max 256px so it stays small
const readLogo = (file) =>
  new Promise((resolve, reject) => {
    if (!file) return reject(new Error("No file"));
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) return reject(new Error("Use a PNG, JPG, WEBP or SVG image"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      if (file.type === "image/svg+xml") return resolve(reader.result);
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

const SAMPLE_BILL = {
  billNumber: "INV-000123",
  createdAt: new Date().toISOString(),
  customerName: "Ramesh",
  customerPhone: "9876543210",
  cashierName: "Cashier",
  items: [
    { productName: "Ponni Rice 5kg", hsnCode: "1006", quantity: 1, unit: "pcs", unitPrice: 340, mrp: 380, taxRate: 5, discount: 0, totalPrice: 340 },
    { productName: "Tomato (loose)", hsnCode: "0702", quantity: 1.25, unit: "kg", unitPrice: 40, mrp: null, taxRate: 0, discount: 0, totalPrice: 50 },
    { productName: "Sunflower Oil 1L", hsnCode: "1512", quantity: 2, unit: "pcs", unitPrice: 145, mrp: 160, taxRate: 5, discount: 10, totalPrice: 280 },
  ],
  subtotal: 680,
  itemDiscount: 10,
  discountAmount: 0,
  taxableAmount: 628.57,
  taxAmount: 29.43,
  cgst: 14.71,
  sgst: 14.72,
  roundOff: 0,
  totalAmount: 670,
  payments: [{ method: "upi", amount: 670 }],
  loyaltyEarned: 6,
  pricesIncludeTax: true,
};

export default function Settings() {
  const { settings, save, preview, apply } = useSettings();
  const { can } = useAuth();
  const isOwner = can("owner");
  const [tab, setTab] = useState(isOwner ? "business" : "account");
  const [menuOpen, setMenuOpen] = useState(false);
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => setForm(settings), [settings]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(settings), [form, settings]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setAppearance = (k, v) => {
    const next = { ...form, [k]: v };
    setForm(next);
    preview(next); // live preview across the whole app
  };

  // Restore the last SAVED theme if the user leaves the page without saving
  const savedRef = useRef(settings);
  useEffect(() => {
    savedRef.current = settings;
  }, [settings]);
  useEffect(() => () => apply(savedRef.current), []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    setSaving(true);
    try {
      await save(form);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setForm(settings);
    apply(settings);
  };

  const onLogo = async (file) => {
    try {
      set("logo", await readLogo(file));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const tabs = [
    ...(isOwner
      ? [
          { value: "business", label: "Business", desc: "Store profile, address & regional format", icon: Store },
          { value: "appearance", label: "Appearance", desc: "Theme mode, brand colour & layout", icon: Palette },
          { value: "billing", label: "Billing & Tax", desc: "GST slabs, bill prefixes & payment rules", icon: Percent },
          { value: "receipt", label: "Receipt", desc: "Paper size, toggles & receipt text", icon: Receipt },
          { value: "inventory", label: "Inventory", desc: "Stock alerts, expiry & category lists", icon: Package },
          { value: "loyalty", label: "Loyalty", desc: "Points earning & redemption rules", icon: Gift },
        ]
      : []),
    { value: "account", label: "My Account", desc: "Profile details, password & plan", icon: User },
  ];
  const activeTab = tabs.find((t) => t.value === tab) || tabs[0];
  const ActiveTabIcon = activeTab.icon;

  const text = (label, key, props = {}, span = 1) => (
    <Field label={label} span={span}>
      <input className="input-field" value={form[key] ?? ""} onChange={(e) => set(key, e.target.value)} {...props} />
    </Field>
  );
  const number = (label, key, props = {}, span = 1) => (
    <Field label={label} span={span} hint={props.hint}>
      <input
        type="number"
        className="input-field"
        value={form[key] ?? ""}
        onChange={(e) => set(key, e.target.value === "" ? "" : Number(e.target.value))}
        min={props.min ?? 0}
        max={props.max}
        step={props.step ?? "any"}
      />
    </Field>
  );
  const toggle = (label, key, description) => <Toggle label={label} description={description} checked={!!form[key]} onChange={(v) => set(key, v)} />;
  const listEditor = (label, key, hint, span = 1) => (
    <Field label={label} hint={hint || "Separate with commas"} span={span}>
      <textarea
        className="input-field"
        rows={2}
        value={(form[key] || []).join(", ")}
        onChange={(e) => set(key, e.target.value.split(",").map((s) => s.trimStart()))}
        onBlur={(e) => set(key, e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
        style={{ resize: "vertical" }}
      />
    </Field>
  );

  return (
    <Page maxWidth={1040}>
      {/* Page Header & Actions */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-1 mb-4">
        <div className="flex flex-col min-w-0 flex-1">
          <h1
            className="text-[28px] leading-[34px] font-semibold tracking-[-0.01em]"
            style={{ fontFamily: "inherit", color: "var(--text-primary)" }}
          >
            Settings
          </h1>
          <div className="flex items-center gap-1.5 mt-1 min-w-0" style={{ color: "var(--text-secondary)" }}>
            {isOwner ? (
              <SlidersHorizontal size={14} style={{ color: "var(--accent-dark)", flexShrink: 0 }} />
            ) : (
              <User size={14} style={{ color: "var(--accent-dark)", flexShrink: 0 }} />
            )}
            <span className="text-[12.5px] font-medium tracking-tight truncate">
              {isOwner ? "Configure your business, look & feel, billing and receipts" : "Your account"}
            </span>
          </div>
        </div>

        {isOwner && tab !== "account" && (
          <div className="flex items-center gap-2 shrink-0">
            {dirty && (
              <button
                type="button"
                onClick={discard}
                className="h-11 px-3.5 rounded-xl text-[12.5px] font-semibold cursor-pointer active:scale-95 transition-transform"
                style={{
                  background: "var(--bg-card)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border)",
                }}
              >
                Discard
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !dirty}
              className="h-11 px-4 rounded-xl text-[12.5px] font-bold flex items-center gap-1.5 border-0 cursor-pointer active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              style={{
                background: dirty ? "#1c140d" : "var(--bg-sunken)",
                color: dirty ? "#ffffff" : "var(--text-muted)",
              }}
            >
              {saving ? (
                <Spinner size={13} color={dirty ? "#ffffff" : "var(--text-muted)"} />
              ) : (
                <Save size={15} style={{ color: dirty ? "#ebc163" : "var(--text-muted)" }} />
              )}
              <span style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>Save changes</span>
            </button>
          </div>
        )}
      </div>

      {/* Unsaved indicator strip */}
      {isOwner && tab !== "account" && dirty && (
        <div
          className="rounded-xl px-3.5 py-2 mb-3.5 flex items-center justify-between gap-2 text-[12px]"
          style={{
            background: "var(--accent-light)",
            border: "1px solid var(--border-strong)",
            color: "var(--text-primary)",
          }}
        >
          <span className="flex items-center gap-2 font-medium min-w-0">
            <Info size={14} style={{ color: "var(--accent-dark)", flexShrink: 0 }} />
            <span className="truncate">You have unsaved changes.</span>
          </span>
          <span
            className="text-[10.5px] font-bold uppercase tracking-wider shrink-0"
            style={{ color: "var(--accent-dark)", whiteSpace: "nowrap", overflowWrap: "normal" }}
          >
            Unsaved
          </span>
        </div>
      )}

      {/* Mobile & Tablet (<1024px): Dark Espresso Menu Dropdown Button */}
      <div className="lg:hidden mb-4">
        <button
          type="button"
          onClick={() => (tabs.length > 1 ? setMenuOpen(true) : null)}
          aria-label="Open settings menu"
          aria-expanded={menuOpen}
          className={`w-full bg-[#1c140d] text-white rounded-2xl p-3.5 flex items-center justify-between gap-3 border-0 shadow-md text-left ${
            tabs.length > 1 ? "cursor-pointer active:scale-[0.99] transition" : "cursor-default"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#ebc163] shrink-0">
              <ActiveTabIcon size={20} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[15px] font-bold text-white tracking-tight leading-snug truncate">
                {activeTab.label}
              </span>
              <span className="text-[12px] text-[#d1c7bd] leading-tight truncate">
                {tabs.length > 1 ? "Tap to switch settings section" : activeTab.desc}
              </span>
            </div>
          </div>
          {tabs.length > 1 && <ChevronDown size={22} className="text-[#d1c7bd] shrink-0" />}
        </button>
      </div>

      {/* Desktop (>=1024px): Full-width horizontal tabs */}
      <div className="hidden lg:block mb-4">
        <Tabs tabs={tabs} value={tab} onChange={setTab} style={{ marginBottom: 0 }} />
      </div>

      {/* All Settings Bottom Sheet Drawer */}
      {menuOpen &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
            <div
              className="absolute inset-0 bg-[#2a2118]/40 backdrop-blur-sm transition-opacity"
              onClick={() => setMenuOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="All Settings"
              className="relative z-10 w-full max-w-md mx-auto rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden"
              style={{
                background: "var(--bg-card)",
                borderTop: "1px solid var(--border)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)",
              }}
            >
              <div className="w-full flex items-center justify-center pt-3 pb-1 md:hidden">
                <div className="w-10 h-1 rounded-full" style={{ background: "var(--border-strong)" }} />
              </div>

              <div
                className="flex items-center justify-between px-5 py-3 shrink-0"
                style={{ borderBottom: "1px solid var(--border)" }}
              >
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={19} style={{ color: "var(--accent-dark)" }} />
                  <h2 className="text-[17px] font-bold" style={{ fontFamily: "inherit", color: "var(--text-primary)" }}>
                    All Settings
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close settings menu"
                  onClick={() => setMenuOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition-colors"
                  style={{ background: "var(--bg-sunken)", color: "var(--text-secondary)" }}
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
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2.5 p-3 rounded-xl border-0 cursor-pointer transition-colors text-left"
                      style={{
                        background: selected ? "var(--accent-light)" : "transparent",
                        color: "var(--text-primary)",
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{
                            background: selected ? "var(--espresso)" : "var(--bg-sunken)",
                            color: selected ? "#ebc163" : "var(--text-secondary)",
                          }}
                        >
                          <Icon size={17} />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span
                            className={`text-[14px] leading-snug truncate ${selected ? "font-bold" : "font-semibold"}`}
                            style={{ color: "var(--text-primary)" }}
                          >
                            {t.label}
                          </span>
                          <span className="text-[11px] leading-tight truncate" style={{ color: "var(--text-muted)" }}>
                            {t.desc}
                          </span>
                        </div>
                      </div>
                      {selected ? (
                        <Check size={18} strokeWidth={2.5} style={{ color: "var(--accent-dark)", flexShrink: 0 }} />
                      ) : (
                        <ChevronRight size={18} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {tab === "business" && (
        <>
          <Section
            icon={Store}
            title="Business profile"
            description="Shown on the sidebar, receipts and invoices."
            badge="Store Info"
          >
            <div
              className="rounded-xl p-3.5 mb-4 flex items-center gap-3.5 flex-wrap"
              style={{
                background: "var(--bg-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                className="w-16 h-16 rounded-xl flex items-center justify-center overflow-hidden shrink-0"
                style={{
                  border: "1.5px dashed var(--border-strong)",
                  background: "var(--bg-card)",
                }}
              >
                {form.logo ? (
                  <img src={form.logo} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                ) : (
                  <Store size={24} style={{ color: "var(--text-muted)" }} />
                )}
              </div>
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <div>
                  <span className="text-[13px] font-semibold block" style={{ color: "var(--text-primary)" }}>
                    Store logo
                  </span>
                  <span className="text-[11.5px] block" style={{ color: "var(--text-muted)" }}>
                    PNG, JPG or WEBP · max 256px for thermal &amp; invoice printouts
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* SVG is deliberately not offered: the logo is inlined into printed
                      receipt HTML, and the server only accepts base64 rasters. */}
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onLogo(e.target.files[0])} />
                  <button
                    type="button"
                    className="h-9 px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                    style={{
                      background: "var(--bg-card)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload size={13} style={{ color: "var(--accent-dark)" }} />
                    <span>Upload logo</span>
                  </button>
                  {form.logo && (
                    <button
                      type="button"
                      className="h-9 px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 border-0 cursor-pointer active:scale-95 transition-transform"
                      style={{
                        background: "var(--danger-light)",
                        color: "var(--danger)",
                      }}
                      onClick={() => set("logo", "")}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <Grid cols={2}>
              {text("Business name *", "businessName", { placeholder: "e.g. Sri Krishna Supermarket" })}
              {text("Tagline (under name in sidebar)", "tagline", { placeholder: "Point of Sale" })}
              {text("Legal / registered name", "legalName")}
              {text("Phone", "phone", { type: "tel" })}
              {text("Email", "email", { type: "email" })}
              {text("Website", "website")}
              <Field label="Address" span={2}>
                <textarea className="input-field" rows={2} value={form.address || ""} onChange={(e) => set("address", e.target.value)} style={{ resize: "vertical" }} />
              </Field>
              {text("City", "city")}
              {text("State", "state")}
              {text("PIN code", "pincode")}
              {text("GSTIN", "gstNumber", { style: { textTransform: "uppercase" }, placeholder: "33ABCDE1234F1Z5" })}
              {text("FSSAI licence no.", "fssaiNumber")}
            </Grid>
          </Section>

          <Section icon={Globe} title="Region & currency" description="Local formatting, tax clock and symbol settings.">
            <Grid cols={3}>
              {text("Currency symbol", "currencySymbol", { maxLength: 4 })}
              {text("Currency code", "currencyCode", { maxLength: 3 })}
              <Field label="Number format">
                <select className="input-field" value={form.locale} onChange={(e) => set("locale", e.target.value)}>
                  <option value="en-IN">India (1,00,000.00)</option>
                  <option value="en-US">International (100,000.00)</option>
                  <option value="en-GB">UK (100,000.00)</option>
                  <option value="en-KE">Kenya (100,000.00)</option>
                  <option value="ar-AE">UAE</option>
                </select>
              </Field>
              <Field label="Time zone" hint="Used for daily reports and day closing">
                <select className="input-field" value={form.timezoneOffsetMinutes} onChange={(e) => set("timezoneOffsetMinutes", Number(e.target.value))}>
                  {[
                    [330, "India (UTC+05:30)"],
                    [345, "Nepal (UTC+05:45)"],
                    [360, "Bangladesh (UTC+06:00)"],
                    [240, "UAE (UTC+04:00)"],
                    [180, "Kenya / Saudi (UTC+03:00)"],
                    [480, "Singapore / Malaysia (UTC+08:00)"],
                    [0, "UTC / UK (UTC+00:00)"],
                    [-300, "US Eastern (UTC-05:00)"],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </Grid>
          </Section>
        </>
      )}

      {tab === "appearance" && (
        <>
          <Section
            icon={Palette}
            title="Theme"
            description="Changes preview instantly — click Save to keep them for everyone in your shop."
            badge="Live Preview"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                ["light", "Light", Sun],
                ["dark", "Dark", Moon],
                ["system", "Follow device", Monitor],
              ].map(([v, label, Icon]) => {
                const active = form.themeMode === v;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAppearance("themeMode", v)}
                    className="p-3.5 rounded-xl flex items-center justify-between gap-2.5 cursor-pointer transition-all text-left"
                    style={{
                      border: `1.5px solid ${active ? "var(--accent)" : "var(--border)"}`,
                      background: active ? "var(--accent-light)" : "var(--bg-secondary)",
                      color: active ? "var(--accent-dark)" : "var(--text-secondary)",
                      fontWeight: 600,
                      fontSize: 13.5,
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon size={17} className="shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {active && <Check size={15} strokeWidth={2.5} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section
            icon={Sparkles}
            title="Brand colour"
            description="Used for buttons, highlights, charts and the active menu item across the whole site."
          >
            <div className="flex gap-2.5 flex-wrap items-center">
              {ACCENTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAppearance("accentColor", c)}
                  aria-label={`Colour ${c}`}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: c,
                    cursor: "pointer",
                    border: form.accentColor === c ? "3px solid var(--text-primary)" : "3px solid transparent",
                    boxShadow: "0 0 0 1px var(--border)",
                  }}
                />
              ))}
              <label
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-[12.5px] font-medium"
                style={{
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border)",
                  color: "var(--text-secondary)",
                }}
              >
                <span>Custom</span>
                <input
                  type="color"
                  value={form.accentColor || "#bf9c5a"}
                  onChange={(e) => setAppearance("accentColor", e.target.value)}
                  style={{ width: 34, height: 28, border: "1px solid var(--border)", borderRadius: 6, background: "none", cursor: "pointer" }}
                />
                <code className="text-[11.5px] font-mono">{form.accentColor}</code>
              </label>
            </div>
            {isAccentTooLight(form.accentColor) && (
              <p className="text-[12px] mt-2.5 font-medium" style={{ color: "var(--danger)" }}>
                Too light — buttons and links in this colour will be hard to see. Pick a deeper shade.
              </p>
            )}
            <div
              className="rounded-xl p-3.5 mt-4 space-y-2.5"
              style={{
                background: "var(--bg-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              <span className="text-[10.5px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
                Live colour preview
              </span>
              <div className="flex gap-2.5 flex-wrap items-center">
                <button type="button" className="btn-accent" style={{ background: "var(--accent)", color: "var(--accent-contrast)" }}>
                  Accent button
                </button>
                <button type="button" className="btn-primary">
                  Primary button
                </button>
                <button type="button" className="btn-ghost">
                  Ghost button
                </button>
                <span className="badge" style={{ background: "var(--accent-light)", color: "var(--accent-dark)" }}>
                  Badge
                </span>
              </div>
            </div>
          </Section>

          <Section icon={LayoutGrid} title="Sidebar & layout" description="Sidebar surface tone, font scaling and density.">
            <Grid cols={2}>
              <Field label="Sidebar style">
                <select className="input-field" value={form.sidebarStyle} onChange={(e) => setAppearance("sidebarStyle", e.target.value)}>
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                  <option value="accent">Brand colour</option>
                </select>
              </Field>
              <Field label={`Text size — ${form.fontScale || 100}%`}>
                <div
                  className="h-[42px] px-3 rounded-xl flex items-center gap-3"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  <input
                    type="range"
                    min={85}
                    max={120}
                    step={5}
                    value={form.fontScale || 100}
                    onChange={(e) => setAppearance("fontScale", Number(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--accent)" }}
                  />
                </div>
              </Field>
            </Grid>
            <div className="mt-3.5">
              <ToggleList>
                <Toggle
                  label="Compact mode"
                  description="Tighter spacing to fit more on screen"
                  checked={!!form.compactMode}
                  onChange={(v) => setAppearance("compactMode", v)}
                />
              </ToggleList>
            </div>
            <button
              type="button"
              className="btn-ghost mt-3.5"
              onClick={async () => {
                try {
                  const r = await settingsAPI.resetAppearance();
                  apply(r.data.data.settings);
                  toast.success("Appearance reset to default");
                } catch (err) {
                  toast.error(getErrorMessage(err));
                }
              }}
            >
              <RotateCcw size={13} /> Reset appearance
            </button>
          </Section>
        </>
      )}

      {tab === "billing" && (
        <>
          <Section icon={Percent} title="Tax (GST)" description="Configure inclusive or exclusive MRP tax rules.">
            <ToggleList>
              {toggle("Enable GST / tax", "taxEnabled", "Tax rate is set on each product (0, 5, 12, 18, 28%)")}
              {toggle("Selling prices include tax", "pricesIncludeTax", "ON = MRP style (tax is inside the price). OFF = tax is added on top.")}
              {toggle("Round off bill total", "roundOff", "Round the final amount to the nearest rupee")}
            </ToggleList>
            <Grid cols={2} style={{ marginTop: 14 }}>
              {text("Tax label", "taxLabel", { placeholder: "GST" })}
              {number("Default tax % for new products", "defaultTaxRate", { max: 100 })}
            </Grid>
          </Section>

          <Section icon={Receipt} title="Numbering" description="Prefixes for generated bills, purchases and returns.">
            <Grid cols={3}>
              {text("Bill prefix", "billPrefix", { maxLength: 10 })}
              {text("Purchase prefix", "purchasePrefix", { maxLength: 10 })}
              {text("Return prefix", "returnPrefix", { maxLength: 10 })}
            </Grid>
            <div
              className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-medium"
              style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}
            >
              <span>Example format:</span>
              <strong className="font-mono" style={{ color: "var(--text-primary)" }}>
                {form.billPrefix || "INV"}-000124
              </strong>
            </div>
          </Section>

          <Section icon={Wallet} title="Payment methods" description="Which buttons appear at checkout.">
            <div className="flex gap-2 flex-wrap">
              {PAYMENT_OPTIONS.map(([v, l]) => {
                const on = (form.paymentMethods || []).includes(v);
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("paymentMethods", on ? form.paymentMethods.filter((m) => m !== v) : [...(form.paymentMethods || []), v])}
                    className="min-h-[40px] px-3.5 rounded-xl flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer active:scale-95 transition-transform"
                    style={{
                      border: `1.5px solid ${on ? "var(--accent)" : "var(--border)"}`,
                      background: on ? "var(--accent-light)" : "var(--bg-secondary)",
                      color: on ? "var(--accent-dark)" : "var(--text-secondary)",
                    }}
                  >
                    {on && <Check size={14} strokeWidth={2.5} />}
                    <span>{l}</span>
                  </button>
                );
              })}
            </div>
            <Grid cols={2} style={{ marginTop: 14 }}>
              <Field label="Default payment method">
                <select className="input-field" value={form.defaultPaymentMethod} onChange={(e) => set("defaultPaymentMethod", e.target.value)}>
                  {(form.paymentMethods || []).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_OPTIONS.find((p) => p[0] === m)?.[1] || m}
                    </option>
                  ))}
                </select>
              </Field>
              {number("Max bill discount (%)", "maxBillDiscountPercent", { max: 100 })}
            </Grid>
          </Section>

          <Section icon={ShieldCheck} title="Rules" description="Control cashier permissions and checkout behaviour.">
            <ToggleList>
              {toggle("Allow credit (due / udhaar) sales", "allowCreditSale")}
              {toggle("Require customer phone for credit sales", "requireCustomerForCredit")}
              {toggle("Cashiers can give discounts", "cashierCanDiscount")}
              {toggle("Cashiers can cancel bills", "cashierCanCancel")}
              {toggle("Print receipt automatically after each sale", "autoPrintAfterSale")}
            </ToggleList>
          </Section>
        </>
      )}

      {tab === "receipt" && (
        <>
          <Section icon={Receipt} title="Receipt format" description="Configure paper size and printed line items.">
            <Grid cols={2}>
              <Field label="Paper size">
                <select className="input-field" value={form.receiptFormat} onChange={(e) => set("receiptFormat", e.target.value)}>
                  <option value="thermal58">Thermal 58 mm (2 inch)</option>
                  <option value="thermal80">Thermal 80 mm (3 inch)</option>
                  <option value="a4">A4 invoice</option>
                </select>
              </Field>
              <div className="flex items-end">
                <button
                  type="button"
                  className="h-[42px] px-4 rounded-xl text-[13px] font-semibold flex items-center gap-2 cursor-pointer active:scale-95 transition-transform"
                  style={{
                    background: "var(--bg-secondary)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border)",
                  }}
                  onClick={() => printReceipt(SAMPLE_BILL, form)}
                >
                  <Printer size={15} style={{ color: "var(--accent-dark)" }} />
                  <span>Print test receipt</span>
                </button>
              </div>
            </Grid>
            <div className="mt-4">
              <ToggleList>
                {toggle("Show logo", "showLogoOnReceipt")}
                {toggle("Show MRP", "showMrpOnReceipt")}
                {toggle("Show 'You saved' line", "showSavingsOnReceipt")}
                {toggle("Show CGST / SGST break-up", "showTaxBreakupOnReceipt")}
                {toggle("Show cashier name", "showCashierOnReceipt")}
              </ToggleList>
            </div>
          </Section>

          <Section icon={Printer} title="Receipt text" description="Custom messages shown at the top and bottom of printed bills.">
            <div className="flex flex-col gap-3.5">
              {text("Header line (optional)", "receiptHeader", { placeholder: "e.g. Free home delivery above ₹500" })}
              {text("Footer message", "receiptFooter")}
              <Field label="Terms & conditions">
                <textarea className="input-field" rows={2} value={form.termsAndConditions || ""} onChange={(e) => set("termsAndConditions", e.target.value)} />
              </Field>
            </div>
          </Section>
        </>
      )}

      {tab === "inventory" && (
        <>
          <Section icon={Package} title="Stock alerts" description="Low-stock thresholds and expiry tracking windows.">
            <Grid cols={2}>
              {number("Default low-stock level", "lowStockThreshold", { hint: "Used when a product has no reorder level" })}
              {number("Expiry alert (days before)", "expiryAlertDays", { min: 1, max: 365 })}
            </Grid>
            <div className="mt-3.5">
              <ToggleList>{toggle("Track expiry dates", "trackExpiry")}</ToggleList>
            </div>
          </Section>

          <Section icon={Layers} title="Lists" description="Master dropdown values used across products and expenses.">
            <div className="flex flex-col gap-3.5">
              {listEditor("Product categories", "categories")}
              {listEditor("Units", "units", "e.g. pcs, kg, g, l, ml, pack")}
              {listEditor("Expense categories", "expenseCategories")}
            </div>
          </Section>
        </>
      )}

      {tab === "loyalty" && (
        <Section
          icon={Gift}
          title="Loyalty points"
          description="Customers earn points on every bill (when their phone number is entered)."
          badge={form.loyaltyEnabled ? "Enabled" : "Off"}
        >
          <ToggleList>{toggle("Enable loyalty points", "loyaltyEnabled")}</ToggleList>
          <Grid cols={3} style={{ marginTop: 14 }}>
            {number(`Points per ${form.currencySymbol || "₹"}100 spent`, "loyaltyEarnPer100", { step: 0.5 })}
            {number(`Value of 1 point (${form.currencySymbol || "₹"})`, "loyaltyPointValue", { step: 0.1 })}
            {number("Minimum points to redeem", "loyaltyMinRedeem")}
          </Grid>
          <div
            className="mt-3.5 px-3.5 py-2.5 rounded-xl flex items-center gap-2 text-[12.5px]"
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <Info size={15} style={{ color: "var(--accent-dark)", flexShrink: 0 }} />
            <span>
              Example: a {form.currencySymbol || "₹"}1,000 bill earns{" "}
              <strong style={{ color: "var(--text-primary)" }}>{Math.floor(10 * (Number(form.loyaltyEarnPer100) || 0))} points</strong> worth{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {form.currencySymbol || "₹"}
                {(Math.floor(10 * (Number(form.loyaltyEarnPer100) || 0)) * (Number(form.loyaltyPointValue) || 0)).toFixed(2)}
              </strong>
              .
            </span>
          </div>
        </Section>
      )}

      {tab === "account" && <AccountPanel />}
    </Page>
  );
}
