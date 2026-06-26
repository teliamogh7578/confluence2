// Inline SVG icon set - single stroke style, currentColor. Keeps the bundle tiny
// and lets icons inherit text colour everywhere.
const P = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  map: <><path d="M9 3 3 5.5v15L9 18l6 3 6-2.5v-15L15 6 9 3Z" /><path d="M9 3v15M15 6v15" /></>,
  truck: <><path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.6" /><circle cx="17.5" cy="18" r="1.6" /></>,
  watch: <><circle cx="12" cy="12" r="3" /><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /></>,
  orders: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 3.5h6v3H9zM8.5 11h7M8.5 15h5" /></>,
  quality: <><path d="M12 3l7 3v6c0 4.5-3 7-7 9-4-2-7-4.5-7-9V6l7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  model: <><path d="M4 4v16h16" /><path d="m7 14 3-4 3 2 4-6" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  download: <><path d="M12 3v12M7 11l5 4 5-4" /><path d="M5 21h14" /></>,
  check: <path d="m5 12 5 5 9-11" />,
  flag: <><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  external: <><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></>,
  filter: <path d="M3 5h18l-7 8v6l-4-2v-4L3 5Z" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3 2 20h20L12 3Z" /><path d="M12 9v5M12 17.5v.5" /></>,
  pin: <><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" /><circle cx="12" cy="10" r="2.4" /></>,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-5.5 7-5.5s7 1.9 7 5.5" /></>,
  wrench: <path d="M15.5 3.5a4.5 4.5 0 0 0-5.9 5.9L3 16v3.5h3.5l6.6-6.6a4.5 4.5 0 0 0 5.9-5.9l-2.8 2.8-2.7-.7-.7-2.7 2.8-2.8Z" />,
  rupee: <path d="M7 4h10M7 8h10M9 4c5 .2 6 1.8 6 4s-2 3.8-6 4H7l9 8" />,
  shield: <path d="M12 3 5 5.5v6c0 4.3 3 6.9 7 8.5 4-1.6 7-4.2 7-8.5v-6L12 3Z" />,
  logout: <><path d="M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3" /><path d="M10 8l-4 4 4 4M6 12h11" /></>,
};

export function Icon({ name, size = 18, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {P[name] || null}
    </svg>
  );
}
