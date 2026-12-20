import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { api } from "../../data/api.js";
import { newPasswordProblem } from "../../lib/password.js";
import { Notice } from "../ui.jsx";
import PasswordField, { NewPasswordFields } from "../PasswordField.jsx";
import Turnstile, { useTurnstile } from "../Turnstile.jsx";
import { AdminAvatar, AdminDialog } from "./AdminUI.jsx";
import AdminIcon from "./AdminIcon.jsx";

const roleLabels = { platform: "Platform administrator", organizer: "Organizer", door: "Door staff" };

export default function AdminAccountMenu() {
  const { user, org, signOut } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const root = useRef(null);
  const trigger = useRef(null);
  const menuId = useId();
  const role = roleLabels[user?.role] || "Account";

  useEffect(() => { setOpen(false); setDialog(null); }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function openDialog(type) {
    trigger.current?.focus();
    setOpen(false);
    setDialog(type);
  }

  return (
    <div ref={root} className="admin-account-menu">
      <button ref={trigger} type="button" className="admin-account-trigger" aria-label="Account menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen((value) => !value)}>
        <AdminAvatar name={user?.name} /><AdminIcon name="down" className="admin-account-chevron" />
      </button>
      {open && <div id={menuId} className="admin-account-dropdown" onBlur={(event) => { if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false); }}>
        <div className="admin-account-summary">
          <AdminAvatar name={user?.name} />
          <div><strong>{user?.name}</strong><span>{user?.email}</span><small>{role}</small></div>
        </div>
        <div className="admin-account-menu-items">
          <button type="button" onClick={() => openDialog("profile")}><AdminIcon name="user" /><span>View profile</span><AdminIcon name="chevron" /></button>
          <button type="button" onClick={() => openDialog("change")}><AdminIcon name="key" /><span>Change password</span><AdminIcon name="chevron" /></button>
          <button type="button" onClick={() => openDialog("reset")}><AdminIcon name="mail" /><span>Reset password</span><AdminIcon name="chevron" /></button>
        </div>
        <div className="admin-account-menu-items admin-account-menu-footer">
          <Link to="/faq" onClick={() => setOpen(false)}><AdminIcon name="help" /><span>Help center</span><AdminIcon name="chevron" /></Link>
          <button type="button" className="admin-account-signout" onClick={() => { setOpen(false); signOut(); }}><AdminIcon name="logout" /><span>Sign out</span></button>
        </div>
      </div>}
      {dialog === "profile" && <AdminDialog title="My profile" subtitle="Your account and workspace details" icon="user" onClose={() => setDialog(null)}>
        <div className="admin-profile-identity"><AdminAvatar name={user?.name} /><div><h3>{user?.name}</h3><span className="badge badge-success">{role}</span></div></div>
        <section className="admin-dialog-card admin-profile-details">
          <h3>Account information</h3>
          <dl className="admin-dialog-facts">
            <div><dt>Full name</dt><dd>{user?.name}</dd></div>
            <div><dt>Email address</dt><dd>{user?.email}</dd></div>
            <div><dt>Account role</dt><dd>{role}</dd></div>
            <div><dt>Account ID</dt><dd><code>{user?.id}</code></dd></div>
            <div><dt>Workspace</dt><dd>{org?.name || "Platform administration"}</dd></div>
          </dl>
        </section>
        <section className="admin-dialog-card admin-profile-details">
          <h3>Account security</h3>
          <div className="admin-profile-security"><button type="button" className="btn btn-secondary" onClick={() => setDialog("change")}><AdminIcon name="key" /> Change password</button><button type="button" className="btn btn-secondary" onClick={() => setDialog("reset")}><AdminIcon name="mail" /> Reset password</button></div>
        </section>
      </AdminDialog>}
      {(dialog === "change" || dialog === "reset") && <AccountPasswordDialog key={dialog} reset={dialog === "reset"} user={user} onClose={() => setDialog(null)} />}
    </div>
  );
}

function AccountPasswordDialog({ reset, user, onClose }) {
  const verification = useTurnstile();
  const formId = useId();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy || !verification.ready) return;
    setError(null);
    const problem = !reset && newPasswordProblem(password, confirmation);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      if (reset) await api.requestPassword({ email: user.email, turnstileToken: verification.token });
      else await api.changePassword({ currentPassword: current, password, turnstileToken: verification.token });
      setCurrent(""); setPassword(""); setConfirmation("");
      setDone(true);
    } catch (failure) {
      setError(failure.message);
      verification.reset();
    } finally { setBusy(false); }
  }

  return (
    <AdminDialog title={reset ? "Reset password" : "Change password"} subtitle={reset ? "Request a secure password reset link" : "Update your account password"} icon={reset ? "mail" : "key"} onClose={onClose} closeDisabled={busy}
      footer={<><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>{done ? "Close" : "Cancel"}</button>{!done && <button type="submit" form={formId} className="btn btn-primary" disabled={busy || !verification.ready}>{busy ? "Submitting…" : reset ? "Send reset link" : "Save password"}</button>}</>}>
      {done ? <Notice kind="success">{reset ? "Password reset requested. Check your account email for the link." : "Your password has been updated. Other signed-in sessions have been signed out."}</Notice> : <form id={formId} className="form-grid admin-account-password-form" onSubmit={submit}>
        {reset ? <>
          <p className="muted">We'll send a password reset link to your sign-in email. The link expires after 30 minutes.</p>
          <div className="admin-account-email"><AdminIcon name="mail" /><div><span>Account email</span><strong>{user.email}</strong></div></div>
        </> : <>
          <PasswordField label="Current password" current value={current} onChange={setCurrent} />
          <NewPasswordFields label="New password" password={password} confirmation={confirmation} setPassword={setPassword} setConfirmation={setConfirmation} />
        </>}
        <Turnstile {...verification.widgetProps} />
        {error && <Notice kind="error">{error}</Notice>}
      </form>}
    </AdminDialog>
  );
}
