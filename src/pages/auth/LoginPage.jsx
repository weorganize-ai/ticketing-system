import { useState } from "react";
import { useNavigate, useLocation, Link, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { Notice, Field } from "../../components/ui.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import PasswordField from "../../components/PasswordField.jsx";
import { doorPath } from "../../lib/doorAccess.js";

const DEMO = [
  { email: "admin@example.com", label: "Platform admin", to: "/platform" },
  { email: "organizer@maple-lantern.example.com", label: "Organizer · Maple Lantern", to: "/organizer" },
  { email: "organizer@sree-events.example.com", label: "Organizer · Sree Events", to: "/organizer" },
];

export function DoorLoginPage() {
  const { orgId } = useParams();
  return <LoginPage key={orgId || "door"} doorStaff />;
}

export default function LoginPage({ doorStaff = false }) {
  const { signIn, loading } = useAuth();
  const { config, select } = useData();
  const { orgId } = useParams();
  const organization = doorStaff && orgId ? select.org(orgId) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const verification = useTurnstile();

  const homeFor = (role) =>
    role === "platform" ? "/platform" : role === "organizer" ? "/organizer" : "/door";

  async function submit(e) {
    e.preventDefault();
    if (busy || loading || !verification.ready) return;
    setErr(null);
    setBusy(true);
    try {
      const user = await signIn(email, password, verification.token, doorStaff ? orgId : undefined);
      navigate(doorStaff ? doorPath(user.orgId, "scanner") : location.state?.from || homeFor(user.role), { replace: true });
    } catch (error) {
      setErr(error.message);
      verification.reset();
    } finally {
      setBusy(false);
    }
  }

  if (doorStaff && (!organization || organization.status !== "active")) {
    return (
      <div className="container narrow">
        <section className="card auth-form-card">
          <h1>Door staff sign-in</h1>
          <Notice kind="info">{orgId ? "This organization’s door staff sign-in link is unavailable." : "Open the sign-in link shared by your event organizer to access your door workspace."}</Notice>
          {!orgId && config.demoSignInEnabled && <p><Link to={doorPath("org_maple")}>Open the Maple Lantern demo</Link></p>}
          <Link to="/login">Regular sign in</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="container auth-layout">
      <aside className="auth-visual">
        <img src="/img/events/contact.webp" alt="A venue team member welcoming guests" />
        <h2>Welcome back.</h2>
        <p>Access your organization, manage events and get ready for your next great experience.</p>
      </aside>
      <div className="card auth-form-card">
        <h1>{doorStaff ? "Door staff sign-in" : "Sign in"}</h1>
        <p>{doorStaff ? `Sign in to the door workspace for ${organization.name}.` : "Enter your account email and password to continue."}</p>
        <form className="form-grid" onSubmit={submit}>
          <Field label="Email" htmlFor="em">
            <input id="em" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="username" />
          </Field>
          <PasswordField current value={password} onChange={setPassword} />
          <Link to={doorStaff ? doorPath(orgId, "forgot-password") : "/forgot-password"}>Set or reset your password</Link>
          <Turnstile {...verification.widgetProps} />
          {err && <Notice kind="error">{err}</Notice>}
          <button className="btn btn-primary btn-block" disabled={busy || loading || !verification.ready}>{busy ? "Signing in…" : "Sign in"} <ExperienceIcon name="arrow" /></button>
        </form>
        {config.demoSignInEnabled && !doorStaff && <div className="auth-demo-accounts">
          <h2>Try a demo account</h2>
          <p>Choose a demo account to fill in its email and password.</p>
          <div className="auth-demo-buttons">
            {DEMO.map((d) => (
              <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword("000000"); }}>
                <span>{d.label}</span>
                <code>{d.email}</code>
              </button>
            ))}
            <Link className="btn btn-secondary" to={doorPath("org_maple")}>Door staff demo <ExperienceIcon name="arrow" /></Link>
          </div>
        </div>}
        {doorStaff && config.demoSignInEnabled && orgId === "org_maple" && (
          <div className="auth-demo-accounts"><button type="button" className="btn btn-secondary" onClick={() => { setEmail("door@maple-lantern.example.com"); setPassword("000000"); }}>Use door staff demo account</button></div>
        )}
        <p className="auth-bottom-note">{doorStaff ? <Link to="/login">Regular sign in</Link> : <>New organization? <Link to="/register">Register to host events</Link> · <Link to="/door/sign-in">Door staff access</Link></>}</p>
      </div>
    </div>
  );
}
