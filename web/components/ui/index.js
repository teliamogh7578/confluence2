"use client";
// ui/ - the shared component library. Token-driven, comfortable density, responsive.
import { useState, useMemo } from "react";
import { Icon } from "./Icons";

export { Icon } from "./Icons";
export { ToastProvider, useToast } from "./Toast";

/* ---- Button / IconButton ------------------------------------------------ */
export function Button({ variant = "default", size, icon, iconRight, children, className = "", ...rest }) {
  const cls = ["btn", variant !== "default" ? variant : "", size === "sm" ? "sm" : "", className].filter(Boolean).join(" ");
  return (
    <button className={cls} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {children}
      {iconRight && <Icon name={iconRight} size={16} />}
    </button>
  );
}

export function IconButton({ icon, label, className = "", ...rest }) {
  return (
    <button className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={18} />
    </button>
  );
}

/* ---- Card --------------------------------------------------------------- */
export function Card({ title, sub, action, padLg, className = "", children }) {
  return (
    <section className={`ui-card ${padLg ? "pad-lg" : ""} ${className}`}>
      {(title || action) && (
        <header className="ui-card-h">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/* ---- StatTile ----------------------------------------------------------- */
export function StatTile({ label, value, sub, delta, accent, icon }) {
  return (
    <div className={`tile ${accent ? "accent" : ""}`}>
      <div className="tk">{icon && <Icon name={icon} size={14} />}{label}</div>
      <div className="tv">{value}</div>
      {(sub || delta) && (
        <div className="ts">
          {delta != null && <span className={`tdelta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}% </span>}
          {sub}
        </div>
      )}
    </div>
  );
}

/* ---- Badge -------------------------------------------------------------- */
export function Badge({ status = "info", dot, children }) {
  return <span className={`badge ${status}`}>{dot && <span className="dot" />}{children}</span>;
}

/* ---- Segmented control -------------------------------------------------- */
export function Seg({ options, value, onChange, ariaLabel }) {
  return (
    <div className="seg" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => {
        const val = o.value ?? o;
        const lbl = o.label ?? o;
        return (
          <button key={val} role="tab" aria-selected={value === val}
            className={value === val ? "active" : ""} onClick={() => onChange(val)}>{lbl}</button>
        );
      })}
    </div>
  );
}

/* ---- SearchInput / Select ---------------------------------------------- */
export function SearchInput({ value, onChange, placeholder = "Search…", style }) {
  return (
    <div className="searchbox" style={style}>
      <Icon name="search" className="ico" />
      <input className="input" value={value} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
    </div>
  );
}

export function Select({ value, onChange, options, ariaLabel }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}>
      {options.map((o) => {
        const val = o.value ?? o;
        const lbl = o.label ?? o;
        return <option key={val} value={val}>{lbl}</option>;
      })}
    </select>
  );
}

/* ---- DataTable (sortable, responsive→cards) ----------------------------- */
// columns: [{ key, label, num, sortable, width, render(row), accessor(row) }]
export function DataTable({ columns, rows, onRowClick, initialSort, rowKey = (r, i) => i, empty }) {
  const [sort, setSort] = useState(initialSort || null); // { key, dir }
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const acc = col?.accessor || ((r) => r[sort.key]);
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = acc(a), vb = acc(b);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
    });
  }, [rows, sort, columns]);

  const clickHead = (c) => {
    if (!c.sortable) return;
    setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "desc" }));
  };

  if (!rows.length && empty) return empty;

  return (
    <div className="ui-table-wrap">
      <table className="ui-table responsive">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`${c.num ? "num" : ""} ${c.sortable ? "sortable" : ""}`}
                style={c.width ? { width: c.width } : undefined} onClick={() => clickHead(c)}>
                {c.label}
                {c.sortable && <span className="arrow">{sort?.key === c.key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey(r, i)} className={onRowClick ? "clickable" : ""}
              onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.num ? "num" : ""} data-label={c.label}>
                  {c.render ? c.render(r, i) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---- Drawer (right sheet / bottom sheet on mobile) ---------------------- */
export function Drawer({ open, title, sub, onClose, footer, children }) {
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header className="drawer-head">
          <div>
            <h2>{title}</h2>
            {sub && <div className="muted" style={{ fontSize: "var(--t-xs)", marginTop: 3 }}>{sub}</div>}
          </div>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <div style={{ padding: "var(--s-4) var(--s-5)", borderTop: "1px solid var(--line)" }}>{footer}</div>}
      </aside>
    </>
  );
}

/* ---- Empty / Skeleton --------------------------------------------------- */
export function Empty({ icon = "spark", title, children }) {
  return (
    <div className="empty">
      <Icon name={icon} size={26} />
      {title && <div className="e-title">{title}</div>}
      {children && <div style={{ maxWidth: "42ch", fontSize: "var(--t-sm)" }}>{children}</div>}
    </div>
  );
}

export function Skeleton({ h = 16, w = "100%", style }) {
  return <div className="skel" style={{ height: h, width: w, ...style }} />;
}
