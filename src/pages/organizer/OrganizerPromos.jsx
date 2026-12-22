import { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminMetric, AdminPageHeader, AdminPanel, AdminProgress, AdminSearch } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { MAX_INTEGER, validPromoCode } from "../../lib/formValidation.js";

export default function OrganizerPromos() {
  const { org, canManage } = useAuth();
  const { select, actions } = useData();
  const promos = select.promosFor(org?.id);
  const [form, setForm] = useState({ code: "", percentOff: 10, maxUses: 100 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const filtered = promos.filter((promo) => promo.code.toLowerCase().includes(query.trim().toLowerCase()) && (filter === "all" || promo.active === (filter === "active")));

  async function add(event) {
    event.preventDefault();
    if (busy || !canManage) return;
    setFormError(null); setBusy(true);
    try {
      await actions.createPromo({ orgId: org.id, code: form.code.trim().toUpperCase(), percentOff: Number(form.percentOff), maxUses: Number(form.maxUses) });
      setForm({ code: "", percentOff: 10, maxUses: 100 });
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  async function toggle(id) {
    if (!canManage) return;
    setError(null); setBusy(true);
    try { await actions.togglePromo(id); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <AdminPageHeader title="Promo codes" description="Create and manage promotional discounts and track their usage." />
      <div className="admin-metrics admin-metrics-three">
        <AdminMetric label="Total promo codes" value={promos.length} icon="tag" color="green" note="All discount codes" />
        <AdminMetric label="Active codes" value={promos.filter((promo) => promo.active).length} icon="check" color="blue" note="Enabled promotions" />
        <AdminMetric label="Total uses" value={promos.reduce((sum, promo) => sum + promo.uses, 0)} icon="chart" color="gold" note="Recorded redemptions" />
      </div>
      {error && <div className="admin-section-gap"><Notice kind="error">{error}</Notice></div>}
      <div className="admin-settings-grid">
        <AdminPanel title="Promotion directory">
          <div className="admin-toolbar"><AdminSearch value={query} onChange={setQuery} placeholder="Search codes" label="Search promo codes" /><select aria-label="Promo status" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Off</option></select></div>
          <AdminTable rows={filtered} resetKey={`${query}|${filter}`} columns={[
            { key: "code", label: "Code", sortValue: (promo) => promo.code, render: (promo) => <code>{promo.code}</code> },
            { key: "discount", label: "Discount", sortValue: (promo) => promo.percentOff, render: (promo) => <strong>{promo.percentOff}% off</strong> },
            { key: "uses", label: "Usage", sortValue: (promo) => promo.uses, render: (promo) => promo.maxUses ? <AdminProgress value={promo.uses} total={promo.maxUses} /> : `${promo.uses} / unlimited` },
            { key: "status", label: "Status", render: (promo) => <span className={`badge ${promo.active ? "badge-success" : "badge-muted"}`}>{promo.active ? "Active" : "Off"}</span> },
            { key: "action", label: "Action", className: "actions-cell", render: (promo) => <button className="btn btn-secondary btn-sm" disabled={busy || !canManage} onClick={() => toggle(promo.id)}>{promo.active ? "Turn off" : "Turn on"}</button> },
          ]} />
        </AdminPanel>
        <AdminPanel title="Create promo code" description="Set a discount and redemption limit.">
          <form className="admin-form-panel" onSubmit={add}>
            <fieldset disabled={!canManage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
            <Field label="Code" htmlFor="promo-code" validate={(value) => validPromoCode(value.trim()) ? "" : "Use letters, numbers, underscores or dashes."}><input required id="promo-code" maxLength={60} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="EARLYBIRD" /></Field>
            <Field label="Percent off" htmlFor="promo-percent"><input required id="promo-percent" type="number" min="1" max="100" value={form.percentOff} onChange={(event) => setForm({ ...form, percentOff: event.target.value })} placeholder="10" /></Field>
            <Field label="Max uses" htmlFor="promo-uses" hint="0 allows unlimited uses"><input required id="promo-uses" type="number" min="0" max={MAX_INTEGER} value={form.maxUses} onChange={(event) => setForm({ ...form, maxUses: event.target.value })} placeholder="0" /></Field>
            {formError && <Notice kind="error">{formError}</Notice>}
            <button className="btn btn-primary btn-block" disabled={busy}><AdminIcon name="plus" /> Create code</button>
            </fieldset>
          </form>
        </AdminPanel>
      </div>
    </>
  );
}
