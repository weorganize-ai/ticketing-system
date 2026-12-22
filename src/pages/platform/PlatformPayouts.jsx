import { useState } from "react";
import { useData } from "../../context/DataContext.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminMetric, AdminPageHeader, AdminPanel, AdminSearch, AdminDialog } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { money, dateTime } from "../../lib/format.js";
import { PAYOUT_BADGE, payoutLabel } from "../organizer/PayoutRequestsPage.jsx";

export default function PlatformPayouts() {
  const { db, select, actions } = useData();
  const requests = db.payoutRequests;
  const balances = db.payoutBalances;
  const [fee, setFee] = useState(String(db.payoutSettings.feePercent ?? ""));
  const [feeMsg, setFeeMsg] = useState(null);
  const [feeBusy, setFeeBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("pending");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // { type, request|orgId, ... }
  const [dialogInput, setDialogInput] = useState("");
  const [dialogError, setDialogError] = useState(null);
  const [feeEdits, setFeeEdits] = useState({});

  const orgName = (id) => select.org(id)?.name || id;
  const sum = (status) => requests.filter((r) => r.status === status).reduce((t, r) => t + r.amountCents, 0);
  const ZERO = { grossCents: 0, feeCents: 0, feePercent: db.payoutSettings.feePercent, netCents: 0, committedCents: 0, availableCents: 0 };
  const balanceFor = (orgId) => balances[orgId] || ZERO;

  const filtered = requests.filter((r) => {
    if (filter !== "all" && r.status !== filter) return false;
    const q = query.trim().toLowerCase();
    return !q || orgName(r.orgId).toLowerCase().includes(q) || r.accountHolder.toLowerCase().includes(q);
  });

  async function saveFee(event) {
    event.preventDefault();
    if (feeBusy) return;
    setFeeMsg(null); setFeeBusy(true);
    try { await actions.setPayoutFee(Number(fee)); setFeeMsg({ kind: "success", text: "Default fee updated." }); }
    catch (err) { setFeeMsg({ kind: "error", text: err.message }); }
    finally { setFeeBusy(false); }
  }

  async function act(fn) {
    setError(null); setBusy(true);
    try { await fn(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveOrgFee(orgId) {
    const raw = feeEdits[orgId];
    await act(() => actions.setOrgPayoutFee(orgId, raw === "" || raw === undefined ? null : Number(raw)));
  }

  function openDialog(type, request) {
    setDialog({ type, request });
    setDialogInput("");
    setDialogError(null);
  }

  async function reveal(orgId) {
    setDialog({ type: "reveal", orgId, loading: true });
    setDialogError(null);
    try {
      const account = await actions.revealPayoutAccount(orgId);
      setDialog({ type: "reveal", orgId, account });
    } catch (err) {
      setDialog({ type: "reveal", orgId });
      setDialogError(err.message);
    }
  }

  async function submitDialog() {
    const { type, request } = dialog;
    setDialogError(null); setBusy(true);
    try {
      if (type === "reject") await actions.rejectPayout(request.id, dialogInput.trim());
      else if (type === "paid") {
        if (!dialogInput.trim()) { setDialogError("Enter the bank transaction reference."); setBusy(false); return; }
        await actions.markPayoutPaid(request.id, dialogInput.trim());
      }
      setDialog(null);
    } catch (err) { setDialogError(err.message); }
    finally { setBusy(false); }
  }

  const orgsWithActivity = Object.keys(balances)
    .map((id) => ({ id, name: orgName(id), ...balances[id] }))
    .filter((o) => o.grossCents > 0 || o.committedCents > 0 || o.feeOverride !== null)
    .sort((a, b) => b.availableCents - a.availableCents);

  return (
    <>
      <AdminPageHeader title="Payouts" description="Review and settle organizer redemption requests, and customize the platform fee." />
      <div className="admin-metrics admin-metrics-three">
        <AdminMetric label="Pending requests" value={requests.filter((r) => r.status === "pending").length} icon="clock" color="gold" note={`${money(sum("pending"))} awaiting review`} />
        <AdminMetric label="Being processed" value={requests.filter((r) => r.status === "approved" || r.status === "processing").length} icon="orders" color="blue" note={`${money(sum("approved") + sum("processing"))} to settle`} />
        <AdminMetric label="Total completed" value={money(sum("paid"))} icon="money" color="green" note="Paid out to organizers" />
      </div>
      {error && <div className="admin-section-gap"><Notice kind="error">{error}</Notice></div>}

      <AdminPanel title="Payout requests" className="admin-section-gap">
        <div className="admin-toolbar">
          <AdminSearch value={query} onChange={setQuery} placeholder="Search organization or holder" label="Search payout requests" />
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="processing">Processing</option>
            <option value="paid">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="all">All statuses</option>
          </select>
        </div>
        <AdminTable rows={filtered} resetKey={`${query}|${filter}`} empty="No matching payout requests." columns={[
          { key: "org", label: "Organization", sortValue: (r) => orgName(r.orgId), render: (r) => <strong>{orgName(r.orgId)}</strong> },
          { key: "requestedAt", label: "Requested", sortValue: (r) => r.requestedAt, render: (r) => dateTime(r.requestedAt) },
          { key: "amount", label: "Amount", sortValue: (r) => r.amountCents, render: (r) => <strong>{money(r.amountCents)}</strong> },
          { key: "available", label: "Avail. balance", sortValue: (r) => balanceFor(r.orgId).availableCents, render: (r) => <span className="muted">{money(balanceFor(r.orgId).availableCents)}</span> },
          { key: "account", label: "To account", render: (r) => <span className="muted">{r.accountHolder} • •••• {r.accountLast4}</span> },
          { key: "status", label: "Status", render: (r) => <span className={`badge ${PAYOUT_BADGE[r.status]}`}>{payoutLabel(r.status)}</span> },
          { key: "action", label: "Actions", className: "actions-cell", render: (r) => (
            <div className="admin-row-actions">
              {r.status === "pending" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => actions.approvePayout(r.id))}>Approve</button>}
              {r.status === "approved" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => actions.processPayout(r.id))}>Process payment</button>}
              {r.status === "processing" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => openDialog("paid", r)}>Mark completed</button>}
              {(r.status === "pending" || r.status === "approved" || r.status === "processing") && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => openDialog("reject", r)}>Reject</button>}
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setDialog({ type: "history", orgId: r.orgId })}><AdminIcon name="orders" /> Details</button>
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => reveal(r.orgId)}><AdminIcon name="eye" /> Bank</button>
            </div>
          ) },
        ]} />
      </AdminPanel>

      <div className="admin-settings-grid">
        <AdminPanel title="Organization balances & fees" description="Net earnings after fee, and a per-organization fee override.">
          <AdminTable rows={orgsWithActivity} rowKey="id" resetKey={String(orgsWithActivity.length)} empty="No organization earnings yet." columns={[
            { key: "name", label: "Organization", sortValue: (o) => o.name, render: (o) => <strong>{o.name}</strong> },
            { key: "net", label: "Net earned", sortValue: (o) => o.netCents, render: (o) => money(o.netCents) },
            { key: "available", label: "Available", sortValue: (o) => o.availableCents, render: (o) => <strong>{money(o.availableCents)}</strong> },
            { key: "fee", label: "Fee %", render: (o) => (
              <div className="payout-fee-edit">
                <input type="number" min="0" max="100" step="0.01" aria-label={`Fee override for ${o.name}`}
                  value={feeEdits[o.id] ?? (o.feeOverride === null ? "" : String(o.feeOverride))}
                  placeholder={`${db.payoutSettings.feePercent} (default)`}
                  onChange={(e) => setFeeEdits((m) => ({ ...m, [o.id]: e.target.value }))} />
                <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => saveOrgFee(o.id)}>Save</button>
              </div>
            ) },
            { key: "reveal", label: "", className: "actions-cell", render: (o) => (
              <div className="admin-row-actions">
                <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setDialog({ type: "history", orgId: o.id })}><AdminIcon name="orders" /> Details</button>
                <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => reveal(o.id)}><AdminIcon name="eye" /> Bank</button>
              </div>
            ) },
          ]} />
        </AdminPanel>
        <AdminPanel title="Platform fee" description="The default fee deducted from organizer earnings before payout.">
          <form className="admin-form-panel" onSubmit={saveFee}>
            <Field label="Default fee percentage" htmlFor="fee-percent" hint="Applied to every organization without an override.">
              <input id="fee-percent" required type="number" min="0" max="100" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
            </Field>
            {feeMsg && <Notice kind={feeMsg.kind}>{feeMsg.text}</Notice>}
            <button className="btn btn-primary btn-block" disabled={feeBusy}><AdminIcon name="check" /> {feeBusy ? "Saving…" : "Save default fee"}</button>
          </form>
        </AdminPanel>
      </div>

      {dialog?.type === "reject" && (
        <AdminDialog title="Reject payout request" subtitle={`${orgName(dialog.request.orgId)} • ${money(dialog.request.amountCents)}`} tone="danger" onClose={() => setDialog(null)}
          footer={<><button className="btn btn-secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={submitDialog}>Reject request</button></>}>
          <Field label="Reason (shared with the organizer)" htmlFor="reject-note">
            <textarea id="reject-note" rows={3} maxLength={500} value={dialogInput} onChange={(e) => setDialogInput(e.target.value)} placeholder="Optional explanation" />
          </Field>
          {dialogError && <Notice kind="error">{dialogError}</Notice>}
        </AdminDialog>
      )}
      {dialog?.type === "paid" && (
        <AdminDialog title="Complete payout" subtitle={`${orgName(dialog.request.orgId)} • ${money(dialog.request.amountCents)}`} onClose={() => setDialog(null)}
          footer={<><button className="btn btn-secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={submitDialog}>Confirm completed</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>Confirm the bank payment is done. This marks the payout completed for the organizer.</p>
          <Field label="Bank transaction reference" htmlFor="paid-ref" hint="Recorded on the payout for both sides.">
            <input id="paid-ref" required maxLength={140} value={dialogInput} onChange={(e) => setDialogInput(e.target.value)} placeholder="e.g. UTR / wire reference" />
          </Field>
          {dialogError && <Notice kind="error">{dialogError}</Notice>}
        </AdminDialog>
      )}
      {dialog?.type === "history" && (() => {
        const b = balanceFor(dialog.orgId);
        const history = requests.filter((r) => r.orgId === dialog.orgId);
        const paidOut = history.filter((r) => r.status === "paid").reduce((t, r) => t + r.amountCents, 0);
        return (
          <AdminDialog title="Organization payouts" subtitle={orgName(dialog.orgId)} icon="orders" size="wide" onClose={() => setDialog(null)}
            footer={<button className="btn btn-primary" onClick={() => setDialog(null)}>Close</button>}>
            <dl className="payout-details admin-section-gap">
              <div><dt>Gross online sales</dt><dd>{money(b.grossCents)}</dd></div>
              <div><dt>Platform fee ({b.feePercent}%{b.feeOverride !== null && b.feeOverride !== undefined ? " · override" : ""})</dt><dd>− {money(b.feeCents)}</dd></div>
              <div><dt>Net earned</dt><dd>{money(b.netCents)}</dd></div>
              <div><dt>Requested / approved / paid</dt><dd>− {money(b.committedCents)}</dd></div>
              <div><dt>Available to redeem</dt><dd><strong>{money(b.availableCents)}</strong></dd></div>
              <div><dt>Total paid out</dt><dd>{money(paidOut)}</dd></div>
            </dl>
            <h4 className="payout-history-heading">Previous transactions ({history.length})</h4>
            <AdminTable rows={history} resetKey={dialog.orgId} defaultPageSize={6} empty="No payout requests yet." columns={[
              { key: "requestedAt", label: "Requested", sortValue: (r) => r.requestedAt, render: (r) => dateTime(r.requestedAt) },
              { key: "amount", label: "Amount", sortValue: (r) => r.amountCents, render: (r) => <strong>{money(r.amountCents)}</strong> },
              { key: "status", label: "Status", render: (r) => <span className={`badge ${PAYOUT_BADGE[r.status]}`}>{payoutLabel(r.status)}</span> },
              { key: "detail", label: "Detail", render: (r) => r.status === "paid" ? <span className="muted">Ref: {r.paidReference}{r.paidAt ? ` · ${dateTime(r.paidAt)}` : ""}</span> : r.status === "rejected" && r.adminNote ? <span className="muted">{r.adminNote}</span> : r.note ? <span className="muted">{r.note}</span> : <span className="muted">—</span> },
            ]} />
          </AdminDialog>
        );
      })()}
      {dialog?.type === "reveal" && (
        <AdminDialog title="Bank details" subtitle={orgName(dialog.orgId)} icon="eye" onClose={() => setDialog(null)}
          footer={<button className="btn btn-primary" onClick={() => setDialog(null)}>Close</button>}>
          {dialog.loading ? <p className="muted">Decrypting…</p> : dialog.account ? (
            <dl className="payout-details">
              <div><dt>Account holder</dt><dd>{dialog.account.accountHolder}</dd></div>
              <div><dt>Bank</dt><dd>{dialog.account.bankName}</dd></div>
              <div><dt>Account number</dt><dd><code>{dialog.account.accountNumber}</code></dd></div>
              {dialog.account.ifsc && <div><dt>IFSC</dt><dd>{dialog.account.ifsc}</dd></div>}
              {dialog.account.upiId && <div><dt>UPI</dt><dd>{dialog.account.upiId}</dd></div>}
              {dialog.account.swift && <div><dt>SWIFT/BIC</dt><dd>{dialog.account.swift}</dd></div>}
              {dialog.account.routingNumber && <div><dt>Routing</dt><dd>{dialog.account.routingNumber}</dd></div>}
              {dialog.account.country && <div><dt>Country</dt><dd>{dialog.account.country}</dd></div>}
              <div><dt>Currency</dt><dd>{dialog.account.currency}</dd></div>
            </dl>
          ) : <Notice kind="error">{dialogError || "Could not load bank details."}</Notice>}
        </AdminDialog>
      )}
    </>
  );
}
