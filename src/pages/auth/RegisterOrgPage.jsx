import { useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { slugify } from "../../data/api.js";
import { Notice, Field } from "../../components/ui.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import { NewPasswordFields } from "../../components/PasswordField.jsx";
import { newPasswordProblem } from "../../lib/password.js";

export default function RegisterOrgPage() {
  const { actions } = useData();
  const verification = useTurnstile();
  const [form, setForm] = useState({
    name: "",
    slug: "",
    contactEmail: "",
    website: "",
    description: "",
    password: "",
    confirmation: "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);

  const set = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({
      ...f,
      [k]: v,
      ...(k === "name" && !f._slugTouched ? { slug: slugify(v) } : {}),
    }));
  };

  async function submit(e) {
    e.preventDefault();
    if (busy || !verification.ready) return;
    setErr(null);
    if (!form.name.trim()) return setErr("Organization name is required.");
    if (!form.contactEmail.trim()) return setErr("A contact email is required.");
    const problem = newPasswordProblem(form.password, form.confirmation);
    if (problem) return setErr(problem);
    setBusy(true);
    try {
      const org = await actions.registerOrganization({
        name: form.name.trim(),
        slug: form.slug || slugify(form.name),
        contactEmail: form.contactEmail.trim(),
        website: form.website.trim(),
        description: form.description.trim(),
        password: form.password,
        turnstileToken: verification.token,
      });
      setForm((value) => ({ ...value, password: "", confirmation: "" }));
      setDone(org);
    } catch (e2) {
      verification.reset();
      setErr(e2.message);
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="container">
        <div className="success-panel">
          <span className="success-icon"><ExperienceIcon name="shield" /></span>
          <h1>Application received</h1>
          <span className="badge badge-warning">Pending review</span>
          <p style={{ marginTop: 16 }}><strong>{done.name}</strong> has been registered. We’ll email <strong>{form.contactEmail}</strong> when your application is reviewed.</p>
          <div className="row">
            <Link to="/login" className="btn btn-primary">Sign in</Link>
            <Link to="/events" className="btn public-outline-button">Browse events</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container auth-layout">
      <aside className="auth-visual">
        <img src="/img/events/organizer.webp" alt="An event organizer coordinating a live concert backstage" />
        <h2>Make your next event happen.</h2>
        <p>Manage your tickets, guest lists, sales and event check-ins from one dashboard.</p>
      </aside>
      <form className="card auth-form-card" onSubmit={submit}>
        <p className="experience-eyebrow">For organizers</p>
        <h1>Register your organization</h1>
        <p>Tell us about your organization. After your application is approved, you'll be able to create events and sell tickets.</p>
        <div className="form-grid">
          <Field label="Organization name" htmlFor="name">
            <input id="name" required maxLength={120} autoComplete="organization" value={form.name} onChange={set("name")} placeholder="e.g. Harbor Tech Talks" />
          </Field>
          <Field label="URL slug" htmlFor="slug" hint="Used in your public links. Lowercase letters, numbers and dashes.">
            <input id="slug" value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value), _slugTouched: true }))} placeholder="harbor-tech" />
          </Field>
          <Field label="Contact email" htmlFor="email" hint="This becomes your organizer sign-in.">
            <input id="email" type="email" required autoComplete="email" value={form.contactEmail} onChange={set("contactEmail")} placeholder="organizers@example.com" />
          </Field>
          <NewPasswordFields
            password={form.password}
            confirmation={form.confirmation}
            setPassword={(password) => setForm((value) => ({ ...value, password }))}
            setConfirmation={(confirmation) => setForm((value) => ({ ...value, confirmation }))}
          />
          <Field label="Website (optional)" htmlFor="site">
            <input id="site" value={form.website} onChange={set("website")} placeholder="https://example.com" />
          </Field>
          <Field label="Description" htmlFor="desc">
            <textarea id="desc" value={form.description} onChange={set("description")} placeholder="What kind of events do you run?" />
          </Field>
          <Turnstile {...verification.widgetProps} />
          {err && <Notice kind="error">{err}</Notice>}
          <p className="form-note">By submitting your application, you agree to our <Link to="/terms-and-conditions" target="_blank">Terms & Conditions</Link> and acknowledge our <Link to="/privacy-policy" target="_blank">Privacy Policy</Link>.</p>
          <button className="btn btn-primary btn-block" disabled={busy || !verification.ready}>
            {busy ? "Submitting…" : "Submit application"} <ExperienceIcon name="arrow" />
          </button>
        </div>
        <p className="auth-bottom-note">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
