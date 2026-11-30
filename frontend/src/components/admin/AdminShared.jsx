// src/components/admin/AdminShared.jsx — shared mobile-first & responsive primitives for Super Admin
import React, { useEffect } from "react";
import ReactDOM from "react-dom";
import { Plus, X } from "lucide-react";

export function AdminPageHeader({ title, subtitle, badge, onCreate }) {
  return (
    <header className="flex flex-col gap-3 mb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[26px] md:text-[28px] font-bold tracking-tight text-[#130b05] leading-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[13px] font-medium text-[#4d453f] mt-0.5">{subtitle}</p>
          )}
        </div>
        {badge && <div className="shrink-0 mt-1">{badge}</div>}
      </div>

      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="w-full md:w-auto md:self-start h-12 md:h-10 px-5 rounded-xl bg-[#2a2118] text-white font-semibold text-[15px] md:text-[14px] flex items-center justify-center gap-2 shadow-sm hover:bg-[#130b05] active:scale-[0.99] transition-all cursor-pointer border-0"
        >
          <Plus size={18} className="text-[#ffdf9c]" />
          <span>New business</span>
        </button>
      )}
    </header>
  );
}

export function AdminStatTile({ label, value, icon: Icon, iconBg = "#f1ede7", iconColor = "#785a00", delta }) {
  return (
    <div className="bg-white rounded-2xl p-4 shadow-[0_2px_8px_-2px_rgba(42,33,24,0.05)] flex flex-col justify-between min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#4d453f] truncate">
          {label}
        </span>
        {Icon && (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: iconBg, color: iconColor }}
          >
            <Icon size={17} />
          </div>
        )}
      </div>
      <div>
        <span className="tabular-nums text-[22px] font-bold text-[#130b05] block leading-none mb-1.5 truncate">
          {value}
        </span>
        {delta !== undefined && delta !== null && (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ebe8e2] text-[11px] font-semibold text-[#4d453f]">
            <span className="text-[#785a00]">{delta >= 0 ? "↑" : "↓"}</span>
            <span>{delta >= 0 ? `+${delta}%` : `${delta}%`} MoM</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function BottomSheetModal({ isOpen, onClose, title, icon: Icon, children, footer }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return ReactDOM.createPortal(
    <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
      <div
        className="absolute inset-0 bg-[#2a2118]/45 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="pt-3 pb-1 flex justify-center md:hidden">
          <div className="w-10 h-1 bg-[#7f756e]/30 rounded-full" />
        </div>
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#f1ede7]">
          <div className="flex items-center gap-2">
            {Icon && <Icon size={20} className="text-[#785a00]" />}
            <h3 className="text-[17px] font-bold text-[#130b05]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-[#f1ede7] hover:bg-[#ebe8e2] flex items-center justify-center text-[#4d453f] border-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="p-4 border-t border-[#f1ede7] bg-[#fdf9f3]" style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}>{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export const BRAND_PRESETS = [
  { hex: "#bf9c5a", label: "Artisan Gold" },
  { hex: "#2A2118", label: "Pure Espresso" },
  { hex: "#583d28", label: "Roasted Amber" },
  { hex: "#1d3f32", label: "Vintage Forest" },
  { hex: "#732b2b", label: "Cabernet" },
];
