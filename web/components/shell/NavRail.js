"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../ui/Icons";
import { useConsole } from "../../context/ConsoleProvider";

// Grouped by the three operational HORIZONS the product is built around, so the
// rail reads as "what do I want to do right now": prevent / optimise / plan.
const GROUPS = [
  {
    label: "Command",
    items: [
      { href: "/", icon: "overview", label: "Overview", exact: true },
    ],
  },
  {
    label: "Prevent",
    note: "stop it before it happens",
    items: [
      { href: "/prevention", icon: "shield", label: "Prevention" },
      { href: "/watchlist", icon: "watch", label: "Repeat offenders" },
      { href: "/bias", icon: "clock", label: "Coverage gap" },
    ],
  },
  {
    label: "Optimise",
    note: "deploy what you have, this week",
    items: [
      { href: "/map", icon: "map", label: "Hotspot map" },
      { href: "/deployment", icon: "truck", label: "Deployment" },
      { href: "/simulator", icon: "spark", label: "What-if planner" },
      { href: "/work-orders", icon: "orders", label: "Work orders", countKey: "openOrders" },
      { href: "/quality", icon: "quality", label: "Booking quality" },
    ],
  },
  {
    label: "Plan",
    note: "fix the street for good",
    items: [
      { href: "/curb", icon: "pin", label: "Curb planner" },
      { href: "/supply", icon: "wrench", label: "Supply fixes" },
      { href: "/pricing", icon: "rupee", label: "Pricing & revenue" },
    ],
  },
  {
    label: "Proof",
    note: "why it can be trusted",
    items: [
      { href: "/model", icon: "model", label: "Model & proof" },
    ],
  },
];

export function NavRail({ onNavigate }) {
  const path = usePathname();
  const { data, orderStatus } = useConsole();

  // live count: open work orders (chronic + emerging not yet resolved)
  const counts = {
    openOrders: (() => {
      if (!data) return null;
      const ids = [...(data.structural || []), ...(data.enforcement || [])].map((r) => r.cell_id);
      const resolved = ids.filter((id) => orderStatus?.[id]?.status === "resolved").length;
      return ids.length - resolved;
    })(),
  };

  const isActive = (it) => (it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/"));

  return (
    <nav className="navrail" aria-label="Console sections">
      {GROUPS.map((g) => (
        <div className="nav-group" key={g.label}>
          <div className="nav-grouphead">
            <span className="ngl">{g.label}</span>
            {g.note && <span className="ngn">{g.note}</span>}
          </div>
          {g.items.map((it) => (
            <Link key={it.href} href={it.href} className={`nav-item ${isActive(it) ? "active" : ""}`}
              onClick={onNavigate} aria-current={isActive(it) ? "page" : undefined}>
              <Icon name={it.icon} className="ico" />
              <span>{it.label}</span>
              {it.countKey && counts[it.countKey] != null && <span className="count">{counts[it.countKey]}</span>}
            </Link>
          ))}
        </div>
      ))}
      <div className="nav-foot">
        <div className="nav-group-label">Study data</div>
        <div style={{ padding: "0 12px", color: "var(--muted)", fontSize: "var(--t-xs)", lineHeight: 1.5 }}>
          {data ? `${data.meta.n_rows.toLocaleString()} records` : "loading…"}<br />
          {data ? data.meta.data_range : ""}
        </div>
      </div>
    </nav>
  );
}
