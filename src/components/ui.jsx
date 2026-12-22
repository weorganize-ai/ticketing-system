// Small presentational building blocks shared across pages.
import { Children, useLayoutEffect, useRef, useState } from "react";
import Loader from "./Loader.jsx";
import { validEmail } from "../lib/formValidation.js";

export function Card({ title, actions, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="row-between" style={{ marginBottom: "var(--sp-3)" }}>
          {title && <h2 className="card-title" style={{ margin: 0 }}>{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ value, label, accent = false }) {
  return (
    <div className={`kpi ${accent ? "kpi-accent" : ""}`}>
      <span className="kpi-value">{value}</span>
      <span className="kpi-label">{label}</span>
    </div>
  );
}

export function Notice({ kind = "info", children }) {
  return <div className={`notice notice-${kind}`} role={kind === "error" ? "alert" : kind === "success" ? "status" : undefined}>{children}</div>;
}

const STATUS_MAP = {
  active: ["badge-success", "Active"],
  published: ["badge-success", "Published"],
  valid: ["badge-success", "Valid"],
  paid: ["badge-success", "Paid"],
  pending: ["badge-warning", "Pending"],
  draft: ["badge-muted", "Draft"],
  rejected: ["badge-danger", "Rejected"],
  inactive: ["badge-danger", "Inactive"],
  cancelled: ["badge-danger", "Cancelled"],
  used: ["badge-warning", "Used"],
  refunded: ["badge-danger", "Refunded"],
};

export function StatusBadge({ status }) {
  const [cls, label] = STATUS_MAP[status] || ["badge-muted", status];
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <p style={{ fontWeight: 700, color: "var(--ink)", margin: "0 0 4px" }}>{title}</p>
      {children && <p style={{ margin: 0 }}>{children}</p>}
    </div>
  );
}

export function RequiredMark() {
  return <span className="required-mark" aria-hidden="true" />;
}

export function Field({ label, hint, error, children, htmlFor, validate, required: requiredOverride }) {
  const root = useRef(null);
  const [touched, setTouched] = useState(false);
  const [validationError, setValidationError] = useState("");
  const required = requiredOverride ?? Children.toArray(children).some((child) => child.props?.required && !child.props.disabled && !child.props.readOnly);
  const message = error || validationError;

  function check(control, showError) {
    if (!control?.willValidate) return;
    const value = control.value;
    let problem = "";
    if (control.required && !(control.autocomplete?.endsWith("password") ? value : value.trim())) problem = `${label} is required.`;
    else if (control.type === "email" && value && !validEmail(value.trim())) problem = "Enter a valid email address.";
    else if (validate) problem = validate(value) || "";
    control.setCustomValidity(problem);
    if (showError) setValidationError(control.validationMessage);
  }

  useLayoutEffect(() => {
    const control = htmlFor && document.getElementById(htmlFor);
    if (!control || !root.current?.contains(control)) return;
    check(control, Boolean(validationError));
    if (message) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
    const description = message ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : null;
    if (description) control.setAttribute("aria-describedby", description);
    else control.removeAttribute("aria-describedby");
  });

  return (
    <div ref={root} className="field" onInvalid={(event) => { setTouched(true); check(event.target, true); }} onBlur={(event) => { if (event.target.willValidate) { setTouched(true); check(event.target, true); } }} onChange={(event) => check(event.target, touched)}>
      {label && <label htmlFor={htmlFor}>{label}{required && <RequiredMark />}</label>}
      {children}
      {hint && !message && <span className="field-hint" id={htmlFor ? `${htmlFor}-hint` : undefined}>{hint}</span>}
      {message && <span className="field-error" id={htmlFor ? `${htmlFor}-error` : undefined} role="alert">{message}</span>}
    </div>
  );
}

export function Loading({ label = "Loading" }) {
  return <Loader label={label} />;
}
