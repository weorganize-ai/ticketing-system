// Branded animated loader. Use `fullscreen` for the initial app splash and the
// plain form for inline/section loading. Respects prefers-reduced-motion (the
// CSS pauses the animations).

export default function Loader({ label = "Loading", fullscreen = false, size = 64 }) {
  return (
    <div className={`loader ${fullscreen ? "loader-full" : ""}`} role="status" aria-live="polite">
      <div className="loader-badge" style={{ width: size, height: size }}>
        <span className="loader-ring" />
        <svg className="loader-mark" viewBox="0 0 48 48" aria-hidden="true">
          <rect x="8" y="16" width="32" height="18" rx="5" fill="currentColor" />
          <circle cx="8" cy="25" r="3.5" fill="var(--page)" />
          <circle cx="40" cy="25" r="3.5" fill="var(--page)" />
          <line x1="24" y1="17" x2="24" y2="33" stroke="var(--page)" strokeWidth="2" strokeDasharray="3 3" strokeLinecap="round" />
        </svg>
      </div>
      {fullscreen && <p className="loader-brand">Ticketing System</p>}
      {label && (
        <p className="loader-label">
          {label}
          <span className="loader-dots" aria-hidden="true"><i /><i /><i /></span>
        </p>
      )}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

// A shimmer placeholder block.
export function Skeleton({ width, height = 16, radius = 8, style }) {
  return (
    <span
      className="skeleton"
      style={{ display: "block", width: width || "100%", height, borderRadius: radius, ...style }}
    />
  );
}

// A grid of placeholder event cards, matching the real event grid layout.
export function SkeletonEventGrid({ count = 6 }) {
  return (
    <div className="event-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="ev-card" key={i} style={{ pointerEvents: "none" }}>
          <Skeleton height={168} radius={0} />
          <div className="ev-body">
            <Skeleton width="40%" height={12} />
            <Skeleton width="80%" height={20} />
            <Skeleton width="60%" height={12} />
            <div className="ev-foot" style={{ border: 0 }}>
              <Skeleton width={70} height={12} />
              <Skeleton width={56} height={20} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
