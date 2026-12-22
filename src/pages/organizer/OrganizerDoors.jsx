import { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminMetric, AdminPageHeader, AdminPanel, AdminSearch } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { api } from "../../data/api.js";

export default function OrganizerDoors() {
  const { org, canManage } = useAuth();
  const { select, actions } = useData();
  const pins = select.doorPinsFor(org?.id);
  const [form, setForm] = useState({ label: "", pin: "" });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const filtered = pins.filter((pin) => pin.label.toLowerCase().includes(query.trim().toLowerCase()) && (filter === "all" || pin.active === (filter === "active")));

  async function add(event) {
    event.preventDefault();
    if (busy || !canManage) return;
    setFormError(null);
    if (!form.label.trim() || !/^\d{4,8}$/.test(form.pin)) { setFormError("Enter a door name and a PIN containing 4–8 digits."); return; }
    setBusy(true);
    try {
      const door = await actions.createDoorPin({ orgId: org.id, label: form.label.trim(), pin: form.pin });
      setCreated({ label: door.label, pin: form.pin });
      setForm({ label: "", pin: "" });
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  async function toggle(id) {
    if (!canManage) return;
    setBusy(true); setError(null);
    try { await actions.toggleDoorPin(id); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <AdminPageHeader title="Door access" description="Configure door PINs used by staff to open the event scanner." />
      <div className="admin-metrics admin-metrics-three">
        <AdminMetric label="Configured doors" value={pins.length} icon="key" color="green" note="All door PINs" />
        <AdminMetric label="Active access" value={pins.filter((pin) => pin.active).length} icon="check" color="blue" note="Enabled PINs" />
        <AdminMetric label="Disabled access" value={pins.filter((pin) => !pin.active).length} icon="clock" color="gold" note="Disabled PINs" />
      </div>
      {error && <div className="admin-section-gap"><Notice kind="error">{error}</Notice></div>}
      <div className="admin-settings-grid">
        <AdminPanel title="Door PINs">
          <div className="admin-toolbar"><AdminSearch value={query} onChange={setQuery} placeholder="Search doors" label="Search door PINs" /><select aria-label="Door status" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Off</option></select></div>
          <AdminTable rows={filtered} resetKey={`${query}|${filter}`} columns={[
            { key: "label", label: "Door", sortValue: (pin) => pin.label, render: (pin) => <strong>{pin.label}</strong> },
            { key: "status", label: "Status", render: (pin) => <span className={`badge ${pin.active ? "badge-success" : "badge-muted"}`}>{pin.active ? "Active" : "Off"}</span> },
            { key: "pin", label: "PIN", render: (pin) => <DoorPinReveal door={pin} /> },
            { key: "action", label: "Action", className: "actions-cell", render: (pin) => <button className="btn btn-secondary btn-sm" disabled={busy || !canManage} onClick={() => toggle(pin.id)}>{pin.active ? "Turn off" : "Turn on"}</button> },
          ]} />
        </AdminPanel>
        <AdminPanel title="Add door PIN" description="Create access for a new entrance.">
          <form className="admin-form-panel" onSubmit={add}>
            <fieldset disabled={!canManage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
            <Field label="Door name" htmlFor="door-name"><input required id="door-name" maxLength={120} value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="Main Door" /></Field>
            <Field label="PIN" htmlFor="door-pin" hint="Enter 4–8 digits" validate={(value) => /^\d{4,8}$/.test(value) ? "" : "Enter a PIN containing 4–8 digits."}><input required id="door-pin" inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8} value={form.pin} onChange={(event) => setForm({ ...form, pin: event.target.value.replace(/\D/g, "") })} placeholder="Enter PIN" /></Field>
            {formError && <Notice kind="error">{formError}</Notice>}
            <button className="btn btn-primary btn-block" disabled={busy}><AdminIcon name="plus" /> Add door</button>
            </fieldset>
            {created && (
              <div role="status" className="door-pin-created">
                <strong>{created.label} PIN <code>{created.pin}</code></strong>
                <p>Share this PIN privately with staff before leaving this page.</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreated(null)}>Hide PIN</button>
              </div>
            )}
          </form>
        </AdminPanel>
      </div>
    </>
  );
}

function DoorPinReveal({ door }) {
  const [pin, setPin] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const label = `${pin === null ? "Show" : "Hide"} PIN for ${door.label}`;

  async function toggle() {
    if (pin !== null) {
      setPin(null);
      return;
    }
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.revealDoorPin(door.id);
      setPin(result.pin);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="door-pin-reveal">
      <div className="door-pin-value">
        <code aria-live="polite" aria-label={pin === null ? "PIN hidden" : undefined}>{pin ?? "••••••"}</code>
        <button type="button" className="admin-icon-button" onClick={toggle} disabled={loading} aria-label={label} title={label} aria-busy={loading}>
          <AdminIcon name={pin === null ? "eye" : "eyeOff"} />
        </button>
      </div>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}
