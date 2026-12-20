import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import AdminIcon from "./AdminIcon.jsx";
import Poster from "../Poster.jsx";
import { PERIODS } from "../../lib/adminData.js";

export function AdminPageHeader({ title, description, actions }) {
  return (
    <div className="admin-page-heading">
      <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {actions && <div className="admin-heading-actions">{actions}</div>}
    </div>
  );
}

export function AdminPeriodSelect({ value, onChange }) {
  return <label className="admin-period-select"><AdminIcon name="calendar" /><select aria-label="Date range" value={value} onChange={(event) => onChange(event.target.value)}>{PERIODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}

export function AdminSearch({ value, onChange, placeholder = "Search...", label = "Search" }) {
  return <label className="admin-search-control"><AdminIcon name="search" /><input type="search" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

export function AdminMetric({ label, value, icon, color = "green", note, change }) {
  return (
    <article className="admin-metric">
      <div className="admin-metric-top"><span>{label}</span><span className={`admin-metric-icon metric-${color}`}><AdminIcon name={icon} /></span></div>
      <strong className="admin-metric-value">{value}</strong>
      <div className="admin-metric-note">
        {change != null && <span className={`admin-metric-change ${change < 0 ? "negative" : ""}`}>{change >= 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}%</span>}
        {note && <span>{note}</span>}
      </div>
    </article>
  );
}

export function AdminPanel({ title, description, action, children, className = "" }) {
  return <section className={`admin-panel ${className}`}>
    {(title || action) && <div className="admin-panel-header"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{action}</div>}
    {children}
  </section>;
}

export function AdminAvatar({ name, className = "" }) {
  const initials = (name || "?").trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("");
  return <span className={`admin-avatar ${className}`} aria-hidden="true">{initials}</span>;
}

export function AdminEventIdentity({ event, href }) {
  return <div className="admin-identity"><div className="admin-event-thumbnail"><Poster category={event.category} color={event.coverColor} slug={event.slug} coverImage={event.coverImage} title={event.title} /></div>
    <div>{href ? <Link className="admin-identity-title" to={href}>{event.title}</Link> : <strong className="admin-identity-title">{event.title}</strong>}<span className="admin-identity-subtitle">{event.venue || event.category || "Event"}</span></div></div>;
}

export function AdminProgress({ value, total, label }) {
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round(value / total * 100))) : 0;
  return <div className="admin-progress"><div className="admin-progress-label"><span>{label || `${value.toLocaleString()} / ${total.toLocaleString()}`}</span><span>{percent}%</span></div><div className="admin-progress-track" role="progressbar" aria-label={label || "Ticket inventory sold"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div style={{ width: `${percent}%` }} /></div></div>;
}

export function AdminDialog({ title, subtitle, icon, size = "regular", tone = "default", children, footer, closeDisabled = false, onClose }) {
  const ref = useRef(null);
  const headingId = useId();
  const descriptionId = useId();
  const backdropPressed = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const previousGutter = root.style.scrollbarGutter;
    const previousPadding = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - root.clientWidth;
    if (scrollbarWidth > 0) {
      const bodyPadding = Number.parseFloat(getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${bodyPadding + scrollbarWidth}px`;
    }
    root.style.scrollbarGutter = "auto";
    root.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      root.style.overflow = previousOverflow;
      root.style.scrollbarGutter = previousGutter;
      document.body.style.paddingRight = previousPadding;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  function close() {
    if (!closeDisabled) onClose();
  }

  return (
    <dialog
      className={`admin-dialog admin-dialog-${size} admin-dialog-tone-${tone}`}
      ref={ref}
      aria-labelledby={headingId}
      aria-describedby={subtitle ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onPointerDown={(event) => { backdropPressed.current = event.target === ref.current; }}
      onClick={(event) => { if (backdropPressed.current && event.target === ref.current) close(); }}
    >
      <header className="admin-dialog-header">
        <div className="admin-dialog-heading">
          {icon && <span className="admin-dialog-icon"><AdminIcon name={icon} /></span>}
          <div><h2 id={headingId}>{title}</h2>{subtitle && <p id={descriptionId}>{subtitle}</p>}</div>
        </div>
        <button type="button" className="admin-icon-button admin-dialog-close" aria-label="Close dialog" disabled={closeDisabled} onClick={close}><AdminIcon name="close" /></button>
      </header>
      <div className="admin-dialog-body">{children}</div>
      <footer className="admin-dialog-footer">
        {footer || <button type="button" className="btn btn-secondary" onClick={close} disabled={closeDisabled}>Close</button>}
      </footer>
    </dialog>
  );
}

export function AdminConfirmDialog({ title, description, confirmLabel, busy = false, error, onConfirm, onClose }) {
  return (
    <AdminDialog
      title={title}
      icon="alert"
      size="small"
      tone="danger"
      closeDisabled={busy}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn admin-confirm-danger" onClick={onConfirm} disabled={busy}>{busy ? "Processing…" : confirmLabel}</button>
      </>}
    >
      <p className="admin-confirm-description">{description}</p>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
    </AdminDialog>
  );
}
