"use client";
import { useState } from "react";
import { useConsole, ROLES } from "../../context/ConsoleProvider";
import { Icon } from "../ui/Icons";

// Real, established headline facts (not fabricated) for the sign-in value panel.
const PROOF = [
  { v: "2.98L", k: "violation records analysed" },
  { v: "211×", k: "morning-vs-evening enforcement gap" },
  { v: "88", k: "chronic spots routed to structural fixes" },
];

export function Login() {
  const { signIn } = useConsole();
  const [id, setId] = useState("");
  const [role, setRole] = useState("dispatcher");

  const submit = (e) => {
    e.preventDefault();
    signIn(id.trim() || "BLR-0000", role);
  };

  return (
    <div className="login">
      <aside className="login-aside">
        <div className="login-grid" aria-hidden="true" />
        <div className="login-glow" aria-hidden="true" />
        <div className="login-aside-in">
          <div className="login-eyebrow">Bengaluru Traffic Police</div>
          <div className="brandmark login-brand"><span className="dotmark" /><span className="name">Park<span className="pk">alore</span></span></div>
          <p className="login-tag">
            Predictive parking-enforcement intelligence. Forecast tomorrow's hotspots, deploy the fleet by
            traffic impact, and route the chronic spots no ticket can fix to DULT for a structural fix.
          </p>
          <div className="login-proof">
            {PROOF.map((p) => (
              <div className="lp" key={p.k}><span className="pv num">{p.v}</span><span className="pk2">{p.k}</span></div>
            ))}
          </div>
        </div>
        <div className="login-foot"><span className="dot" /> Enforcement intelligence console · demo access</div>
      </aside>

      <main className="login-main">
        <form className="login-card" onSubmit={submit}>
          <div className="lc-badge"><Icon name="shield" size={13} /> Secure console</div>
          <h1 className="lc-title">Sign in</h1>
          <p className="lc-sub">Enter your officer ID and choose your role to open the console.</p>

          <label className="lc-field">
            <span className="lc-label">Officer ID</span>
            <div className="lc-input">
              <Icon name="user" size={16} />
              <input value={id} onChange={(e) => setId(e.target.value)} placeholder="BLR-2048" autoFocus
                aria-label="Officer ID" autoComplete="off" spellCheck="false" />
            </div>
          </label>

          <div className="lc-field">
            <span className="lc-label">Your role</span>
            <div className="lc-roles">
              {Object.entries(ROLES).map(([k, r]) => (
                <button type="button" key={k} className={`lc-role ${role === k ? "on" : ""}`}
                  onClick={() => setRole(k)} aria-pressed={role === k}>
                  <span className="lr-l">{r.label}</span>
                  <span className="lr-b">{r.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          <button type="submit" className="btn primary lc-submit">Enter console <Icon name="arrow" size={16} /></button>
          <p className="lc-note">Demo access — credentials aren't validated. Your role tailors the views; you can switch it any time from the top bar.</p>
        </form>
      </main>
    </div>
  );
}
