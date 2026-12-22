import { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminPageHeader, AdminPanel } from "../../components/admin/AdminUI.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";

const EMPTY = {
  region: "IN", accountHolder: "", bankName: "", accountNumber: "", accountType: "savings",
  ifsc: "", upiId: "", swift: "", routingNumber: "", country: "", currency: "INR",
};

export default function PayoutBankPage() {
  const { org, canManage } = useAuth();
  const { select, actions, db } = useData();
  const existing = select.payoutAccountFor(org?.id);
  const [form, setForm] = useState(() => (existing
    ? { ...EMPTY, ...existing, accountNumber: "", currency: existing.currency || "INR", accountType: existing.accountType || (existing.region === "INTL" ? "checking" : "savings") }
    : EMPTY));
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const isIN = form.region === "IN";

  function switchRegion(region) {
    set({ region, currency: region === "IN" ? "INR" : "USD", accountType: region === "IN" ? "savings" : "checking" });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !canManage) return;
    setError(null); setDone(false); setBusy(true);
    try {
      await actions.savePayoutAccount({ ...form, orgId: org.id });
      setDone(true);
      set({ accountNumber: "" });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (!db.payoutSettings.encryptionReady) {
    return (
      <>
        <AdminPageHeader title="Bank details" description="Where your ticket earnings are paid out." />
        <Notice kind="warning">Secure storage for bank details is not configured on the server yet. Please ask the platform administrator to set the <code>PAYOUT_ENC_KEY</code> before adding an account.</Notice>
      </>
    );
  }

  return (
    <>
      <AdminPageHeader title="Bank details" description="Add the account where your ticket earnings are paid out. Your account number is encrypted and never shown in full again." />
      <div className="admin-settings-grid">
        <AdminPanel title={existing ? "Update bank account" : "Add bank account"} description="These details are used by the platform to transfer your approved payouts.">
          <form className="admin-form-panel" onSubmit={submit}>
            {!canManage && <Notice kind="warning">Bank details are locked until an administrator approves your organization.</Notice>}
            <fieldset disabled={!canManage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
            <Field label="Bank region" htmlFor="pay-region" hint="Choose the format that matches your bank.">
              <select id="pay-region" value={form.region} onChange={(e) => switchRegion(e.target.value)}>
                <option value="IN">India (IFSC / UPI)</option>
                <option value="INTL">International (SWIFT / IBAN)</option>
              </select>
            </Field>
            <Field label="Account holder name" htmlFor="pay-holder">
              <input id="pay-holder" required maxLength={140} value={form.accountHolder} onChange={(e) => set({ accountHolder: e.target.value })} placeholder="Name as on the bank account" />
            </Field>
            <Field label="Bank name" htmlFor="pay-bank">
              <input id="pay-bank" required maxLength={140} value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} placeholder="e.g. HDFC Bank" />
            </Field>
            <Field label={isIN ? "Account number" : "IBAN / account number"} htmlFor="pay-number" hint={existing ? `Current: •••• ${existing.accountLast4}. Enter a number only to change it.` : undefined}>
              <input id="pay-number" required={!existing} inputMode="text" maxLength={34} value={form.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} placeholder={existing ? "Leave blank to keep current" : (isIN ? "9–18 digits" : "IBAN or account number")} autoComplete="off" />
            </Field>
            {existing && !form.accountNumber && <Notice kind="info">Leaving the number blank will re-submit the other fields but you must re-enter the account number to change it.</Notice>}
            <Field label="Account type" htmlFor="pay-type">
              <select id="pay-type" value={form.accountType} onChange={(e) => set({ accountType: e.target.value })}>
                {isIN ? <><option value="savings">Savings</option><option value="current">Current</option></>
                      : <><option value="checking">Checking</option><option value="savings">Savings</option><option value="current">Current</option></>}
              </select>
            </Field>
            {isIN ? (
              <>
                <Field label="IFSC code" htmlFor="pay-ifsc">
                  <input id="pay-ifsc" required maxLength={11} value={form.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} placeholder="HDFC0001234" style={{ textTransform: "uppercase" }} />
                </Field>
                <Field label="UPI ID" htmlFor="pay-upi" hint="Optional.">
                  <input id="pay-upi" maxLength={256} value={form.upiId} onChange={(e) => set({ upiId: e.target.value })} placeholder="name@bank" />
                </Field>
              </>
            ) : (
              <>
                <Field label="Bank country" htmlFor="pay-country" hint="2-letter code.">
                  <input id="pay-country" required maxLength={2} value={form.country} onChange={(e) => set({ country: e.target.value.toUpperCase() })} placeholder="US" style={{ textTransform: "uppercase" }} />
                </Field>
                <Field label="SWIFT / BIC" htmlFor="pay-swift" hint="SWIFT or a 9-digit routing number is required.">
                  <input id="pay-swift" maxLength={11} value={form.swift} onChange={(e) => set({ swift: e.target.value.toUpperCase() })} placeholder="AAAABBCCDDD" style={{ textTransform: "uppercase" }} />
                </Field>
                <Field label="Routing number" htmlFor="pay-routing" hint="Optional if SWIFT is given.">
                  <input id="pay-routing" maxLength={9} value={form.routingNumber} onChange={(e) => set({ routingNumber: e.target.value })} placeholder="9 digits" />
                </Field>
              </>
            )}
            <Field label="Payout currency" htmlFor="pay-currency" hint="Informational — your account's currency.">
              <input id="pay-currency" required maxLength={3} value={form.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} placeholder="INR" style={{ textTransform: "uppercase" }} />
            </Field>
            {error && <Notice kind="error">{error}</Notice>}
            {done && <Notice kind="success">Bank details saved securely.</Notice>}
            <button className="btn btn-primary btn-block" disabled={busy}><AdminIcon name="check" /> {busy ? "Saving…" : "Save bank details"}</button>
            </fieldset>
          </form>
        </AdminPanel>
        <AdminPanel title="Current account on file" description="This is what the platform sees — the full number stays encrypted.">
          {existing ? (
            <dl className="payout-details">
              <div><dt>Account holder</dt><dd>{existing.accountHolder}</dd></div>
              <div><dt>Bank</dt><dd>{existing.bankName}</dd></div>
              <div><dt>Account</dt><dd>{existing.accountMasked}</dd></div>
              <div><dt>Region</dt><dd>{existing.region === "IN" ? "India" : "International"}</dd></div>
              {existing.ifsc && <div><dt>IFSC</dt><dd>{existing.ifsc}</dd></div>}
              {existing.upiId && <div><dt>UPI</dt><dd>{existing.upiId}</dd></div>}
              {existing.swift && <div><dt>SWIFT/BIC</dt><dd>{existing.swift}</dd></div>}
              {existing.routingNumber && <div><dt>Routing</dt><dd>{existing.routingNumber}</dd></div>}
              {existing.country && <div><dt>Country</dt><dd>{existing.country}</dd></div>}
              <div><dt>Currency</dt><dd>{existing.currency}</dd></div>
            </dl>
          ) : <p className="muted">No bank account saved yet. Add one to request payouts.</p>}
        </AdminPanel>
      </div>
    </>
  );
}
