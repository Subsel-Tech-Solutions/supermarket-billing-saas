// src/components/shared/AccountPanel.jsx
// "My account" — name, phone and password for whoever is signed in. Shared, because both
// the shop Settings page and the platform admin panel need it and neither should be the
// only way for a user to change their own password.
import React, { useState } from "react";
import toast from "react-hot-toast";
import { Save, Key, Eye, EyeOff, Mail, Phone, User, ShieldCheck, Lock, Info, BadgeCheck, CreditCard } from "lucide-react";
import { authAPI } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { formatDate, getErrorMessage, ROLE_LABELS } from "../../utils/helpers";
import { Spinner } from "./UI";

/**
 * @param {boolean} showSubscription  shop plan summary — off in the admin panel, where the
 *                                    admin has no shop of their own to show a plan for.
 */
export default function AccountPanel({ showSubscription = true }) {
  const { user, shop, setUser, isSuperAdmin } = useAuth();
  const [profile, setProfile] = useState({ username: user?.username || "", phone: user?.phone || "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState("");

  const saveProfile = async () => {
    const name = profile.username.trim();
    const phone = (profile.phone || "").trim();
    if (!name) return toast.error("Name is required");
    // Clicking Save without touching anything used to report "Profile updated"
    if (name === (user?.username || "") && phone === (user?.phone || "")) return toast("No changes to save");
    setBusy("profile");
    try {
      const r = await authAPI.updateProfile({ username: name, phone });
      setUser(r.data.data.user);
      localStorage.setItem("user", JSON.stringify(r.data.data.user));
      toast.success("Profile updated");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const changePassword = async () => {
    if (pw.newPassword.length < 6) return toast.error("New password must be at least 6 characters");
    if (pw.newPassword !== pw.confirm) return toast.error("Passwords do not match");
    setBusy("pw");
    try {
      await authAPI.changePassword({ currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const canUpdatePw = pw.currentPassword.length > 0 && pw.newPassword.length >= 6 && pw.newPassword === pw.confirm;

  return (
    <div className="space-y-4">
      {/* PROFILE CARD */}
      <section className="bg-white rounded-2xl p-5 shadow-sm flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BadgeCheck size={21} className="text-[#785a00]" />
            <h2 className="text-[20px] font-semibold text-[#130b05]">Profile</h2>
          </div>
          <span className="text-[11px] font-bold text-[#785a00] bg-[#fdd272]/35 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
            Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-semibold text-[#130b05]" htmlFor="account-name">
              Name
            </label>
            <div className="relative flex items-center">
              <input
                id="account-name"
                type="text"
                value={profile.username}
                onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                className="w-full h-12 px-3.5 pr-10 bg-[#f7f3ed] text-[#130b05] text-[15px] rounded-xl border-0 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
              />
              <User size={18} className="absolute right-3 text-[#7f756e] pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-semibold text-[#130b05]" htmlFor="account-phone">
              Phone
            </label>
            <div className="relative flex items-center">
              <input
                id="account-phone"
                type="tel"
                placeholder="e.g. +91 98765 43210"
                value={profile.phone || ""}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                className="w-full h-12 px-3.5 pr-10 bg-[#f7f3ed] text-[#130b05] placeholder:text-[#7f756e] text-[15px] rounded-xl border-0 tabular-nums focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
              />
              <Phone size={18} className="absolute right-3 text-[#7f756e] pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-semibold text-[#130b05]">Email (login)</label>
            <div className="h-12 px-3.5 bg-[#ebe8e2]/70 rounded-xl flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Mail size={17} className="text-[#7f756e] shrink-0" />
                <span className="text-[14px] text-[#130b05] font-bold truncate">{user?.email || "—"}</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#785a00] bg-[#ffdf9c]/70 px-2 py-0.5 rounded-full shrink-0">
                <Lock size={12} />
                <span>Verified</span>
              </span>
            </div>
            <p className="text-[12px] text-[#7f756e] pl-1 flex items-center gap-1">
              <Info size={13} />
              <span>Cannot be changed — this is your login</span>
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-semibold text-[#130b05]">Role</label>
            <div className="h-12 px-3.5 bg-[#ebe8e2]/70 rounded-xl flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[#785a00]" />
                <span className="text-[14px] text-[#130b05] font-bold">
                  {isSuperAdmin ? "Platform admin" : ROLE_LABELS[user?.role] || user?.role || "—"}
                </span>
              </div>
              {isSuperAdmin && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-[#e6e2dc] text-[#4d453f] font-semibold tabular-nums">
                  Tier 1
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#7f756e] pl-1">
              {isSuperAdmin ? "Platform administrator" : "Set by the business owner under Staff"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={saveProfile}
          disabled={busy === "profile"}
          className="w-full md:w-auto md:self-start px-6 h-12 bg-[#2a2118] text-white rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm hover:bg-[#130b05] active:scale-[0.98] transition-all border-0 cursor-pointer"
        >
          {busy === "profile" ? <Spinner size={14} color="#ffffff" /> : <Save size={18} className="text-[#ebc163]" />}
          <span>Save profile</span>
        </button>
      </section>

      {/* CHANGE PASSWORD CARD */}
      <section className="bg-white rounded-2xl p-5 shadow-sm flex flex-col gap-5">
        <div className="flex items-center gap-2">
          <Key size={21} className="text-[#785a00]" />
          <h2 className="text-[20px] font-semibold text-[#130b05]">Change password</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { id: "current-password", key: "currentPassword", showKey: "current", label: "Current password", autoComplete: "current-password" },
            { id: "new-password", key: "newPassword", showKey: "next", label: "New password", autoComplete: "new-password" },
            { id: "confirm-password", key: "confirm", showKey: "confirm", label: "Confirm new password", autoComplete: "new-password" },
          ].map((f) => (
            <div key={f.id} className="flex flex-col gap-1.5">
              <label className="text-[14px] font-semibold text-[#130b05]" htmlFor={f.id}>
                {f.label}
              </label>
              <div className="relative flex items-center">
                <input
                  id={f.id}
                  type={showPw[f.showKey] ? "text" : "password"}
                  placeholder="••••••••"
                  autoComplete={f.autoComplete}
                  value={pw[f.key]}
                  onChange={(e) => setPw({ ...pw, [f.key]: e.target.value })}
                  className="w-full h-12 pl-3.5 pr-11 bg-[#f7f3ed] text-[#130b05] placeholder:text-[#7f756e] text-[15px] rounded-xl border-0 tabular-nums focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2a2118]"
                />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPw((s) => ({ ...s, [f.showKey]: !s[f.showKey] }))}
                  className="absolute right-1 w-10 h-10 flex items-center justify-center text-[#7f756e] hover:text-[#130b05] bg-transparent border-0 cursor-pointer"
                >
                  {showPw[f.showKey] ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={changePassword}
          disabled={busy === "pw" || !canUpdatePw}
          className={`w-full md:w-auto md:self-start px-6 h-12 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 border-0 transition-all ${
            canUpdatePw && busy !== "pw"
              ? "bg-[#2a2118] text-white hover:bg-[#130b05] cursor-pointer shadow-sm"
              : "bg-[#e6e2dc] text-[#7f756e] cursor-not-allowed"
          }`}
        >
          {busy === "pw" ? <Spinner size={14} color="#ffffff" /> : <Key size={18} />}
          <span>Update password</span>
        </button>
      </section>

      {showSubscription && shop && (
        <section className="bg-white rounded-2xl p-5 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard size={20} className="text-[#785a00]" />
              <h2 className="text-[20px] font-semibold text-[#130b05]" style={{ fontFamily: "inherit" }}>
                Subscription
              </h2>
            </div>
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                shop.subscriptionActive ? "text-[#15803d] bg-[#dcfce7]" : "text-[#93000a] bg-[#ffdad6]"
              }`}
              style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}
            >
              {shop.subscriptionActive ? "Active" : "Expired"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl p-3.5 bg-[#f7f3ed] flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7f756e]">Plan</span>
              <span className="text-[16px] font-bold text-[#130b05] truncate">
                {shop.planLabel || shop.plan}
              </span>
            </div>

            <div className="rounded-xl p-3.5 bg-[#f7f3ed] flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7f756e]">Valid till</span>
              <span
                className={`text-[16px] font-bold truncate tabular ${
                  shop.subscriptionActive ? "text-[#130b05]" : "text-[#ba1a1a]"
                }`}
              >
                {shop.subscriptionEnds ? formatDate(shop.subscriptionEnds) : "Lifetime"}
              </span>
            </div>

            <div className="rounded-xl p-3.5 bg-[#f7f3ed] flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7f756e]">Limits</span>
              <span className="text-[13.5px] font-semibold text-[#2a2118] leading-snug">
                {shop.limits?.maxUsers ? `${shop.limits.maxUsers} users` : "Unlimited users"} ·{" "}
                {shop.limits?.maxProducts ? `${shop.limits.maxProducts} products` : "Unlimited products"}
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
