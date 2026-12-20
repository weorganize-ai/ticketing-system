// Small presentational building blocks shared across pages.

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
  return <div className={`notice notice-${kind}`}>{children}</div>;
}

const STATUS_MAP = {
  active: ["badge-success", "Active"],
  published: ["badge-success", "Published"],
  valid: ["badge-success", "Valid"],
  paid: ["badge-success", "Paid"],
  pending: ["badge-warning", "Pending"],
  draft: ["badge-muted", "Draft"],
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

export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div className="field">
      {label && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return (
    <div className="empty" role="status">
      {label}
    </div>
  );
}
