import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { doorPath } from "../../lib/doorAccess.js";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import { Field, Notice } from "../../components/ui.jsx";
import { api } from "../../data/api.js";
import { NewPasswordFields } from "../../components/PasswordField.jsx";
import { newPasswordProblem } from "../../lib/password.js";

export default function PasswordPage({ reset = false }) {
  const { hash } = useLocation();
  const { orgId } = useParams();
  const { select } = useData();
  const organization = orgId && select.org(orgId);
  const [resetOrgId, setResetOrgId] = useState(orgId);
  const recoveryPath = orgId ? doorPath(orgId, "forgot-password") : "/forgot-password";
  const token = new URLSearchParams(hash.slice(1)).get("token") || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const verification = useTurnstile();

  async function submit(event) {
    event.preventDefault();
    if (busy || !verification.ready) return;
    setError(null);
    const problem = reset && newPasswordProblem(password, confirmation);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const turnstileToken = verification.token;
      if (reset) {
        const result = await api.resetPassword({ token, password, turnstileToken, orgId });
        setResetOrgId(result?.doorOrgId || orgId);
      } else await api.requestPassword({ email, turnstileToken }, orgId);
      setPassword("");
      setConfirmation("");
      setDone(true);
    } catch (failure) {
      setError(failure.message);
      verification.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container narrow">
      <section className="card auth-form-card">
        <h1>{reset ? "Choose a new password" : "Set or reset your password"}</h1>
        {orgId && <p>{organization?.name || "Organization"} door staff account</p>}
        {done ? (
          <Notice kind="success">{reset ? "Your password was updated. You can now sign in." : "If an account uses that address, you’ll receive a password reset email."}</Notice>
        ) : reset && !token ? (
          <Notice kind="error">This reset link is incomplete. <Link to={recoveryPath}>Request a new link</Link></Notice>
        ) : (
          <form className="form-grid" onSubmit={submit}>
            {reset ? (
              <NewPasswordFields
                label="New password"
                password={password}
                confirmation={confirmation}
                setPassword={setPassword}
                setConfirmation={setConfirmation}
              />
            ) : (
              <Field label="Account email" htmlFor="recovery-email">
                <input id="recovery-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              </Field>
            )}
            <Turnstile {...verification.widgetProps} />
            {error && <Notice kind="error">{error} {reset && <Link to={recoveryPath}>Request a new link</Link>}</Notice>}
            <button className="btn btn-primary btn-block" disabled={busy || !verification.ready}>
              {busy ? "Submitting…" : reset ? "Save password" : "Email me a reset link"}
            </button>
          </form>
        )}
        <p className="auth-bottom-note"><Link to={resetOrgId ? doorPath(resetOrgId) : "/login"}>Back to sign in</Link></p>
      </section>
    </div>
  );
}
