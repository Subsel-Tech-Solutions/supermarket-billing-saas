// src/components/inventory/Suppliers.jsx — suppliers / vendors with payable balance
import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom";
import toast from "react-hot-toast";
import { Truck, Plus, Edit2, Wallet, Trash2, Search, X, Phone, Mail, Badge, FileText, MapPin, CheckCircle2 } from "lucide-react";
import { supplierAPI } from "../../services/api";
import { formatCurrency, formatDate, formatDateTime, getErrorMessage, num } from "../../utils/helpers";
import { Page, PageLoader, EmptyState, Table, Th, Td, Modal, Spinner, MiniStat, Pill, ConfirmDialog } from "../shared/UI";
import PaymentModal from "../customers/PaymentModal";

const EMPTY = { name: "", contactPerson: "", phone: "", email: "", gstNumber: "", address: "", notes: "", openingBalance: "" };

export default function Suppliers() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState(null); // null | {} | supplier
  const [detail, setDetail] = useState(null);
  const [payFor, setPayFor] = useState(null);
  const [delFor, setDelFor] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await supplierAPI.getAll();
      setRows(r.data.data.suppliers);
      setSummary(r.data.data.summary);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (s) => {
    try {
      const r = await supplierAPI.getById(s.id);
      setDetail(r.data.data);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  const filtered = rows.filter((s) => {
    const q = search.toLowerCase();
    return !q || [s.name, s.phone, s.contactPerson, s.gstNumber].some((v) => String(v || "").toLowerCase().includes(q));
  });

  return (
    <Page>
      {/* Header */}
      <div className="flex flex-col gap-3 mb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 style={{ fontSize: "clamp(24px, 5vw, 28px)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em", lineHeight: 1.2 }}>
              Suppliers
            </h1>
            <p className="text-[13.5px] font-medium mt-0.5 tabular-nums" style={{ color: "var(--text-muted)" }}>
              {rows.length} {rows.length === 1 ? "supplier" : "suppliers"} registered
            </p>
          </div>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider shrink-0 mt-1"
            style={{ background: "var(--bg-sunken)", color: "var(--text-secondary)" }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--accent)" }} />
            Main Vault
          </span>
        </div>

        <button
          type="button"
          onClick={() => setEdit({})}
          className="w-full md:w-auto md:self-start h-12 md:h-10 px-5 rounded-xl font-semibold text-[14.5px] flex items-center justify-center gap-2 border-0 cursor-pointer shadow-sm active:scale-[0.98] transition-all"
          style={{ background: "var(--espresso, #2a2118)", color: "#fffdf9" }}
        >
          <Plus size={17} style={{ color: "var(--accent, #bf9c5a)" }} />
          <span>Add supplier</span>
        </button>
      </div>

      {/* Summary Stats */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 mb-4 tabular-nums">
          <div className="p-4 rounded-2xl shadow-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <span className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
              Active Vendors
            </span>
            <span className="text-[21px] font-bold mt-1 block" style={{ color: "var(--text-primary)" }}>
              {rows.length} {rows.length === 1 ? "Account" : "Accounts"}
            </span>
          </div>
          <div className="p-4 rounded-2xl shadow-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <span className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-muted)" }}>
              Total Payable
            </span>
            <span className="text-[21px] font-bold mt-1 block" style={{ color: num(summary.totalPayable) > 0 ? "var(--accent-dark)" : "var(--text-primary)" }}>
              {formatCurrency(summary.totalPayable)}
            </span>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative w-full md:max-w-sm mb-3.5">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search supplier, phone, GSTIN..."
          className="w-full h-11 pl-10 pr-4 rounded-xl text-[14px] outline-none"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)", boxShadow: "var(--shadow)" }}
        />
      </div>

      {loading ? (
        <div className="card p-6"><PageLoader /></div>
      ) : filtered.length === 0 ? (
        <div className="card"><EmptyState icon={Truck} title="No suppliers" description="Add the distributors / wholesalers you buy from." /></div>
      ) : (
        <>
          {/* Mobile Supplier Card Stack */}
          <div className="flex flex-col gap-2.5 md:hidden tabular-nums">
            {filtered.map((s) => {
              const initials = String(s.name || "S").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
              const owed = num(s.balance);
              return (
                <div
                  key={s.id}
                  onClick={() => openDetail(s)}
                  className="rounded-2xl p-4 shadow-sm flex flex-col gap-3 cursor-pointer active:scale-[0.99] transition-transform"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-[14px] shrink-0"
                        style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[15px] font-bold truncate" style={{ color: "var(--text-primary)" }}>{s.name}</p>
                        <p className="text-[12.5px] truncate" style={{ color: "var(--text-muted)" }}>
                          {[s.contactPerson, s.phone].filter(Boolean).join(" · ") || "No contact info"}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[15px] font-bold font-mono" style={{ color: "var(--text-primary)" }}>
                        {formatCurrency(s.balance)}
                      </p>
                      <span
                        className="inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold mt-0.5"
                        style={
                          owed > 0
                            ? { background: "rgba(var(--accent-rgb), 0.2)", color: "var(--accent-dark)" }
                            : { background: "var(--bg-sunken)", color: "var(--text-muted)" }
                        }
                      >
                        {owed > 0 ? "Due" : "Settled"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 gap-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <span className="text-[11.5px] font-mono truncate" style={{ color: "var(--text-muted)" }}>
                      {s.gstNumber ? `GST: ${s.gstNumber}` : "No GSTIN"}
                    </span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        title="Pay"
                        onClick={() => setPayFor(s)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center border-0 cursor-pointer"
                        style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
                      >
                        <Wallet size={14} />
                      </button>
                      <button
                        type="button"
                        title="Edit"
                        onClick={() => setEdit(s)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center border-0 cursor-pointer"
                        style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setDelFor(s)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center border-0 cursor-pointer"
                        style={{ background: "var(--bg-sunken)", color: "var(--danger)" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block card" style={{ overflow: "hidden" }}>
            <Table>
              <thead>
                <tr>
                  <Th>Supplier</Th>
                  <Th>Contact</Th>
                  <Th>GSTIN</Th>
                  <Th align="right">Payable</Th>
                  <Th align="center">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} className="table-row-hover">
                    <Td primary>
                      <button onClick={() => openDetail(s)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text-primary)", fontWeight: 600, fontSize: 13.5, textAlign: "left" }}>
                        {s.name}
                      </button>
                    </Td>
                    <Td label="Contact" muted>{[s.contactPerson, s.phone].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td label="GSTIN" mono muted>
                      {s.gstNumber || "—"}
                    </Td>
                    <Td label="Payable" align="right">{num(s.balance) > 0 ? <Pill tone="danger">{formatCurrency(s.balance)}</Pill> : <span style={{ color: "var(--text-muted)" }}>{formatCurrency(s.balance)}</span>}</Td>
                    <Td label="Actions" align="center">
                      <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                        <button className="btn-ghost" style={{ padding: "5px 9px" }} title="Pay" onClick={() => setPayFor(s)}>
                          <Wallet size={13} />
                        </button>
                        <button className="btn-ghost" style={{ padding: "5px 9px" }} title="Edit" onClick={() => setEdit(s)}>
                          <Edit2 size={13} />
                        </button>
                        <button className="btn-ghost" style={{ padding: "5px 9px" }} title="Delete" onClick={() => setDelFor(s)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}

      <SupplierForm supplier={edit} onClose={() => setEdit(null)} onSaved={load} />
      <PaymentModal
        isOpen={!!payFor}
        onClose={() => setPayFor(null)}
        title={`Pay ${payFor?.name || ""}`}
        balance={num(payFor?.balance)}
        methods={["cash", "upi", "bank", "cheque", "card", "other"]}
        onSubmit={async (p) => {
          await supplierAPI.pay(payFor.id, p);
          toast.success("Payment recorded");
          load();
        }}
      />
      <ConfirmDialog
        isOpen={!!delFor}
        onClose={() => setDelFor(null)}
        title="Remove supplier"
        message={`Remove ${delFor?.name}? Purchase history is kept.`}
        onConfirm={async () => {
          try {
            await supplierAPI.delete(delFor.id);
            toast.success("Supplier removed");
            setDelFor(null);
            load();
          } catch (e) {
            toast.error(getErrorMessage(e));
          }
        }}
      />
      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title={detail?.supplier.name} maxWidth={680}>
        {detail && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-grid-3" style={{ gap: 10 }}>
              <MiniStat label="Payable" value={formatCurrency(detail.supplier.balance)} tone={num(detail.supplier.balance) > 0 ? "danger" : undefined} />
              <MiniStat label="Purchases" value={detail.purchases.length} />
              <MiniStat label="Products supplied" value={detail.productCount} />
            </div>
            <p style={{ fontSize: 13, fontWeight: 600 }}>Purchases</p>
            <Table minWidth={460}>
              <thead>
                <tr>
                  <Th>No.</Th>
                  <Th>Date</Th>
                  <Th align="right">Total</Th>
                  <Th align="right">Due</Th>
                </tr>
              </thead>
              <tbody>
                {detail.purchases.map((p) => (
                  <tr key={p.id}>
                    <Td primary mono>
                      {p.purchaseNumber} {p.status === "cancelled" && <Pill tone="danger">cancelled</Pill>}
                    </Td>
                    <Td label="Date" muted>{formatDate(p.purchaseDate)}</Td>
                    <Td label="Total" align="right" mono>
                      {formatCurrency(p.totalAmount)}
                    </Td>
                    <Td label="Due" align="right" mono style={{ color: num(p.dueAmount) > 0 ? "var(--danger)" : undefined }}>
                      {formatCurrency(p.dueAmount)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p style={{ fontSize: 13, fontWeight: 600 }}>Payments</p>
            {detail.payments.length === 0 && <p style={{ fontSize: 13, color: "var(--text-muted)" }}>None</p>}
            {detail.payments.map((p) => (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: "1px solid var(--border)", padding: "5px 0" }}>
                <span>
                  {formatDateTime(p.createdAt)} · {p.method.toUpperCase()} {p.reference ? `· ${p.reference}` : ""}
                </span>
                <b className="tabular">{formatCurrency(p.amount)}</b>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </Page>
  );
}

function SupplierForm({ supplier, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const isEdit = !!supplier?.id;
  useEffect(() => {
    if (supplier) setForm({ ...EMPTY, ...supplier, openingBalance: "" });
  }, [supplier]);

  useEffect(() => {
    if (!supplier) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [supplier, onClose]);

  if (!supplier) return null;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.name.trim()) return toast.error("Supplier name is required");
    setSaving(true);
    try {
      if (isEdit) await supplierAPI.update(supplier.id, form);
      else await supplierAPI.create(form);
      toast.success(isEdit ? "Supplier updated" : "Supplier added");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 flex items-end md:items-center justify-center" style={{ zIndex: 9999 }}>
      <div
        className="absolute inset-0 backdrop-blur-sm"
        style={{ background: "rgba(42, 33, 24, 0.45)" }}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit supplier" : "Add supplier"}
        className="relative z-10 w-full max-w-lg md:max-w-xl rounded-t-[28px] md:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden"
        style={{ background: "var(--bg-card)", borderTop: "1px solid var(--border)" }}
      >
        <div className="w-full pt-3 pb-1 flex justify-center md:hidden">
          <div className="w-12 h-1.5 rounded-full" style={{ background: "var(--border-strong)" }} />
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--accent-dark)" }}>
              Procurement Ledger
            </span>
            <h2 className="text-[22px] font-bold leading-tight" style={{ color: "var(--text-primary)" }}>
              {isEdit ? "Edit supplier" : "Add supplier"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close supplier modal"
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center border-0 cursor-pointer"
            style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
          >
            <X size={19} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 md:px-5 py-4 space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                Name <span style={{ color: "var(--accent-dark)" }}>*</span>
              </label>
              <span className="text-[11px] font-semibold" style={{ color: "var(--accent-dark)" }}>Required</span>
            </div>
            <input
              type="text"
              autoFocus
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="e.g. Metro Cash & Carry, Lakshmi Enterprises"
              className="w-full h-12 rounded-xl px-4 text-[15px] shadow-sm outline-none"
              style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Contact person */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
                Contact person
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={form.contactPerson || ""}
                  onChange={(e) => set("contactPerson", e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full h-12 rounded-xl px-4 pr-10 text-[15px] shadow-sm outline-none"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                />
                <Badge size={18} className="absolute right-3.5 pointer-events-none" style={{ color: "var(--text-muted)" }} />
              </div>
            </div>

            {/* Phone */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
                Phone
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-[12.5px] font-semibold pointer-events-none" style={{ color: "var(--text-muted)" }}>
                  +91 |
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.phone || ""}
                  onChange={(e) => set("phone", e.target.value)}
                  placeholder="98765 43210"
                  className="w-full h-12 rounded-xl pl-14 pr-10 text-[15px] shadow-sm outline-none tabular-nums"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                />
                <Phone size={18} className="absolute right-3.5 pointer-events-none" style={{ color: "var(--text-muted)" }} />
              </div>
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
                Email
              </label>
              <div className="relative flex items-center">
                <input
                  type="email"
                  value={form.email || ""}
                  onChange={(e) => set("email", e.target.value)}
                  placeholder="supplier@domain.com"
                  className="w-full h-12 rounded-xl px-4 pr-10 text-[15px] shadow-sm outline-none"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                />
                <Mail size={18} className="absolute right-3.5 pointer-events-none" style={{ color: "var(--text-muted)" }} />
              </div>
            </div>

            {/* GSTIN */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                  GSTIN
                </label>
                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>15-Digit Tax ID</span>
              </div>
              <div className="relative flex items-center">
                <input
                  type="text"
                  maxLength={15}
                  value={form.gstNumber || ""}
                  onChange={(e) => set("gstNumber", e.target.value.toUpperCase())}
                  placeholder="e.g. 29AAAAA0000A1Z5"
                  className="w-full h-12 rounded-xl px-4 pr-10 font-mono uppercase tracking-wider text-[14px] shadow-sm outline-none tabular-nums"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                />
                <FileText size={18} className="absolute right-3.5 pointer-events-none" style={{ color: "var(--text-muted)" }} />
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
              Address
            </label>
            <div className="relative">
              <textarea
                rows={3}
                value={form.address || ""}
                onChange={(e) => set("address", e.target.value)}
                placeholder="Distributor warehouse address, City, Pincode..."
                className="w-full h-24 rounded-xl p-3.5 text-[14px] shadow-sm outline-none resize-none"
                style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
              <MapPin size={18} className="absolute right-3.5 bottom-3.5 pointer-events-none" style={{ color: "var(--text-muted)" }} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-2">
            {!isEdit && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
                  Opening balance (you owe)
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3.5 text-[16px] font-bold pointer-events-none" style={{ color: "var(--text-primary)" }}>
                    ₹
                  </span>
                  <input
                    type="number"
                    min="0"
                    inputMode="decimal"
                    value={form.openingBalance}
                    onChange={(e) => set("openingBalance", e.target.value)}
                    placeholder="0.00"
                    className="w-full h-12 rounded-xl pl-8 pr-14 text-[16px] font-semibold shadow-sm outline-none tabular-nums"
                    style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                  />
                  <span className="absolute right-3 text-[11px] font-bold px-2 py-0.5 rounded" style={{ background: "var(--bg-sunken)", color: "var(--text-muted)" }}>
                    INR
                  </span>
                </div>
              </div>
            )}

            <div className={`space-y-1.5 ${isEdit ? "md:col-span-2" : ""}`}>
              <label className="text-[11px] font-bold uppercase tracking-wider block" style={{ color: "var(--text-secondary)" }}>
                Notes
              </label>
              <input
                type="text"
                value={form.notes || ""}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="Payment terms, delivery schedules, credit days..."
                className="w-full h-12 rounded-xl px-4 text-[14px] shadow-sm outline-none"
                style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
            </div>
          </div>
        </div>

        <div className="px-4 py-3.5 flex items-center gap-3" style={{ background: "var(--bg-card)", borderTop: "1px solid var(--border)", boxShadow: "0 -8px 20px rgba(42,33,24,0.06)", paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}>
          <button
            type="button"
            onClick={onClose}
            className="w-1/2 h-12 rounded-xl font-semibold text-[15px] flex items-center justify-center border-0 cursor-pointer"
            style={{ background: "var(--bg-sunken)", color: "var(--text-primary)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="w-1/2 h-12 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 border-0 cursor-pointer shadow-sm"
            style={{ background: "var(--espresso, #2a2118)", color: "#fffdf9" }}
          >
            {saving ? <Spinner size={15} color="#fffdf9" /> : <CheckCircle2 size={18} style={{ color: "var(--accent, #bf9c5a)" }} />}
            <span>Save</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
