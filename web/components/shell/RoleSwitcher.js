"use client";
import { useState, useRef, useEffect } from "react";
import { Icon } from "../ui/Icons";
import { useConsole, ROLES } from "../../context/ConsoleProvider";

export function RoleSwitcher() {
  const { role, setRole } = useConsole();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const cur = ROLES[role] || ROLES.dispatcher;
  return (
    <div className="roleswitch" ref={ref} style={{ position: "relative" }}>
      <button className="rs-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="user" size={15} />
        <span>{cur.label}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="rs-menu" role="menu">
          {Object.entries(ROLES).map(([key, r]) => (
            <button key={key} role="menuitemradio" aria-checked={role === key}
              className={role === key ? "active" : ""} onClick={() => { setRole(key); setOpen(false); }}>
              <div className="rs-l">{r.label}</div>
              <div className="rs-b">{r.blurb}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
