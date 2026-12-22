import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminMetric, AdminPageHeader, AdminPanel } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { money, dateTime } from "../../lib/format.js";

export const PAYOUT_BADGE = {
  pending: "badge-warning", approved: "badge-info", processing: "badge-processing",
  paid: "badge-success", rejected: "badge-danger", cancelled: "badge-muted",
};
export const PAYOUT_LABELS = { paid: "Completed" };
export const payoutLabel = (s) => PAYOUT_LABELS[s] || s.charAt(0).toUpperCase() + s.slice(1);

export default function PayoutRequestsPage() {
  const { org, canManage } = useAuth();
  const { select, actions } = useData();
  const balance = select.payoutBalanceFor(org?.id) || { grossCents: 0, feeCents: 0, feePercent: 0, netCents: 0, committedCents: 0, availableCents: 0 };
  const account = select.payoutAccountFor(org?.id);
  const requests = select.payoutRequestsFor(org?.id);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy || !canManage) return;
    setFormError(null); setBusy(true);
    try {
      const cents = Math.round(Number(amount) * 100);
      await actions.requestPayout({ orgId: org.id, amountCents: cents, note: note.trim() });
      setAmount(""); setNote("");
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  async function cancel(id) {
    if (!canManage) return;
    setError(null); setBusy(true);
    try { await actions.cancelPayout(id); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <AdminPageHeader title="Redeem earnings" description="Request a payout of your available balance to your bank account." />
      <div className="admin-metrics admin-metrics-three">
        <AdminMetric label="Net earned" value={money(balance.netCents)} icon="money" color="green" note={`Online sales after ${balance.feePercent}% platform fee`} />
        <AdminMetric label="Requested / paid" value={money(balance.committedCents)} icon="orders" color="blue" note="Pending, in progress and completed" />
        <AdminMetric label="Available to redeem" value={money(balance.availableCents)} icon="check" color="gold" note="You can request up to this amount" />
      </div>
      {error && <div className="admin-section-gap"><Notice kind="error">{error}</Notice></div>}
      <div className="admin-settings-grid">
        <AdminPanel title="Payout history" description="Every request you have made and its status.">
          <AdminTable rows={requests} resetKey={String(requests.length)} empty="No payout requests yet." columns={[
            { key: "requestedAt", label: "Requested", sortValue: (r) => r.requestedAt, render: (r) => dateTime(r.requestedAt) },
            { key: "amount", label: "Amount", sortValue: (r) => r.amountCents, render: (r) => <strong>{money(r.amountCents)}</strong> },
            { key: "status", label: "Status", render: (r) => <span className={`badge ${PAYOUT_BADGE[r.status]}`}>{payoutLabel(r.status)}</span> },
            { key: "detail", label: "Details", render: (r) => r.status === "paid" ? <span className="muted">Ref: {r.paidReference}</span> : r.status === "rejected" && r.adminNote ? <span className="muted">{r.adminNote}</span> : r.note ? <span className="muted">{r.note}</span> : <span className="muted">—</span> },
            { key: "action", label: "Action", className: "actions-cell", render: (r) => r.status === "pending" ? <button className="btn btn-secondary btn-sm" disabled={busy || !canManage} onClick={() => cancel(r.id)}>Cancel</button> : null },
          ]} />
        </AdminPanel>
        <AdminPanel title="Request a payout" description="Funds are sent to your saved bank account after admin approval.">
          {!canManage ? (
            <Notice kind="warning">Payout requests are locked until an administrator approves your organization.</Notice>
          ) : !account ? (
            <Notice kind="warning">Add your <Link to="/organizer/payouts/bank">bank details</Link> before requesting a payout.</Notice>
          ) : balance.availableCents <= 0 ? (
            <Notice kind="info">You have no available balance to redeem right now.</Notice>
          ) : (
            <form className="admin-form-panel" onSubmit={submit}>
              <p className="payout-dest muted"><AdminIcon name="building" /> {account.bankName} • {account.accountMasked}</p>
              <Field label="Amount" htmlFor="payout-amount" hint={`Available: ${money(balance.availableCents)}`}>
                <input id="payout-amount" required type="number" min="0.01" step="0.01" max={(balance.availableCents / 100).toFixed(2)} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
              </Field>
              <Field label="Note" htmlFor="payout-note" hint="Optional message for the admin.">
                <textarea id="payout-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Settlement for December events" />
              </Field>
              {formError && <Notice kind="error">{formError}</Notice>}
              <button className="btn btn-primary btn-block" disabled={busy}><AdminIcon name="money" /> {busy ? "Submitting…" : "Request payout"}</button>
            </form>
          )}
        </AdminPanel>
      </div>
    </>
  );
}
