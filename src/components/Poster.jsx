// Category photos with a decorative SVG fallback for custom categories.
import { eventImage } from "../lib/eventCategories.js";
import { useId, useState } from "react";
import { eventCoverUrl } from "../data/api.js";

function motif(category) {
  const c = (category || "").toLowerCase();
  const gold = "#e9c75a";
  const line = "#ffffff";
  const soft = "rgba(255,255,255,0.85)";

  if (c.includes("music") || c.includes("concert"))
    return (
      <g fill="none" stroke={line} strokeWidth="5" strokeLinecap="round">
        {/* microphone */}
        <circle cx="200" cy="96" r="26" fill={gold} stroke="none" />
        <rect x="190" y="118" width="20" height="40" rx="10" fill={gold} stroke="none" />
        <path d="M172 150a28 28 0 0 0 56 0" />
        <line x1="200" y1="178" x2="200" y2="196" />
        {/* sound waves */}
        <path d="M120 120q-14 0-14-24" stroke={soft} strokeWidth="4" />
        <path d="M100 130q-22 0-22-40" stroke={soft} strokeWidth="4" />
        <path d="M280 120q14 0 14-24" stroke={soft} strokeWidth="4" />
        <path d="M300 130q22 0 22-40" stroke={soft} strokeWidth="4" />
      </g>
    );
  if (c.includes("gala"))
    return (
      <g>
        <path d="M176 80h48l-8 44a16 16 0 0 1-32 0z" fill={gold} />
        <line x1="200" y1="124" x2="200" y2="176" stroke={line} strokeWidth="5" />
        <ellipse cx="200" cy="182" rx="26" ry="8" fill={gold} />
        <g fill={line}>
          <path d="M150 70l4 10 10 2-8 7 2 11-8-6-8 6 2-11-8-7 10-2z" />
          <path d="M258 96l3 8 9 1-7 6 2 9-7-5-7 5 2-9-7-6 9-1z" opacity="0.8" />
        </g>
      </g>
    );
  if (c.includes("theatre") || c.includes("theater"))
    return (
      <g>
        <path d="M150 86c30-10 54-10 54 18s-14 46-30 46-30-26-30-46c0-8 2-14 6-18z" fill={gold} />
        <path d="M250 86c-30-10-54-10-54 18s14 46 30 46 30-26 30-46c0-8-2-14-6-18z" fill={line} opacity="0.92" />
        <circle cx="166" cy="112" r="4" fill="#1b1a16" />
        <circle cx="186" cy="112" r="4" fill="#1b1a16" />
        <circle cx="214" cy="112" r="4" fill="#1b1a16" />
        <circle cx="234" cy="112" r="4" fill="#1b1a16" />
      </g>
    );
  if (c.includes("sport"))
    return (
      <g>
        <path d="M172 78h56v18a28 28 0 0 1-56 0z" fill={gold} />
        <path d="M172 82h-16a16 16 0 0 0 16 16" fill="none" stroke={line} strokeWidth="5" />
        <path d="M228 82h16a16 16 0 0 1-16 16" fill="none" stroke={line} strokeWidth="5" />
        <rect x="194" y="120" width="12" height="24" fill={gold} />
        <rect x="178" y="144" width="44" height="12" rx="4" fill={line} />
        <rect x="186" y="156" width="28" height="20" rx="4" fill={gold} />
      </g>
    );
  if (c.includes("film"))
    return (
      <g>
        <rect x="150" y="92" width="100" height="70" rx="8" fill={gold} />
        <g fill="#1b1a16">
          <rect x="158" y="100" width="12" height="12" /><rect x="230" y="100" width="12" height="12" />
          <rect x="158" y="142" width="12" height="12" /><rect x="230" y="142" width="12" height="12" />
        </g>
        <circle cx="200" cy="127" r="18" fill="#1b1a16" />
        <circle cx="200" cy="127" r="7" fill={line} />
        <path d="M150 86l100-14 6 18-100 14z" fill={line} opacity="0.9" />
      </g>
    );
  if (c.includes("art"))
    return (
      <g>
        <path d="M200 80c34 0 58 22 58 48 0 18-16 20-28 20-10 0-14 6-14 14 0 8-6 14-16 14-30 0-58-22-58-50s24-46 58-46z" fill={gold} />
        <circle cx="176" cy="110" r="7" fill="#e86f5a" />
        <circle cx="200" cy="100" r="7" fill="#4aa0d6" />
        <circle cx="224" cy="110" r="7" fill="#42954f" />
        <circle cx="182" cy="134" r="7" fill="#9a7ad6" />
      </g>
    );
  if (c.includes("festival"))
    return (
      <g>
        <path d="M140 160l60-80 60 80z" fill={gold} />
        <path d="M170 160l30-40 30 40z" fill="#1b1a16" opacity="0.25" />
        <g stroke={line} strokeWidth="4" fill="none">
          <path d="M120 86q20 16 40 0t40 0 40 0 40 0" />
        </g>
        <g fill={line}>
          <circle cx="120" cy="86" r="4" /><circle cx="280" cy="86" r="4" />
        </g>
      </g>
    );
  // default: ticket + star
  return (
    <g>
      <rect x="150" y="96" width="100" height="64" rx="12" fill={gold} />
      <circle cx="150" cy="128" r="8" fill="#1b1a16" />
      <circle cx="250" cy="128" r="8" fill="#1b1a16" />
      <line x1="200" y1="100" x2="200" y2="156" stroke="#1b1a16" strokeWidth="4" strokeDasharray="5 5" />
      <path d="M200 60l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z" fill={line} />
    </g>
  );
}

export default function Poster({ category, color = "#2b2a24", className = "", slug, coverImage, previewUrl, title }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [failed, setFailed] = useState(null);
  const uploaded = previewUrl || eventCoverUrl(coverImage);
  const artwork = uploaded && failed !== uploaded ? uploaded : eventImage(category, slug);
  if (artwork) {
    return <img className={`event-artwork ${className}`} src={artwork} alt={`${title || category || "Event"} cover`} onError={uploaded && artwork === uploaded ? () => setFailed(uploaded) : undefined} />;
  }
  return (
    <svg
      className={className}
      viewBox="0 0 400 240"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={`${category || "Event"} artwork`}
      style={{ display: "block", width: "100%", height: "100%" }}
    >
      <defs>
        <linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={color} />
          <stop offset="1" stopColor="#15140f" />
        </linearGradient>
        <radialGradient id={`r${uid}`} cx="50%" cy="20%" r="80%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="240" fill={`url(#g${uid})`} />
      <rect width="400" height="240" fill={`url(#r${uid})`} />
      {/* spotlight beams */}
      <polygon points="120,-20 150,-20 60,260 -40,260" fill="#ffffff" opacity="0.06" />
      <polygon points="300,-20 270,-20 360,260 460,260" fill="#ffffff" opacity="0.06" />
      {motif(category)}
      {/* confetti */}
      <g opacity="0.9">
        <rect x="60" y="40" width="9" height="9" rx="2" fill="#c9a227" transform="rotate(20 64 44)" />
        <circle cx="340" cy="56" r="5" fill="#e86f5a" />
        <rect x="320" y="190" width="8" height="8" rx="2" fill="#42954f" transform="rotate(15 324 194)" />
        <circle cx="70" cy="200" r="5" fill="#4aa0d6" />
        <circle cx="360" cy="150" r="4" fill="#c9a227" />
      </g>
    </svg>
  );
}
