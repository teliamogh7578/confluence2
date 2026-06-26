"use client";
import { useState } from "react";
import { useConsole } from "../../context/ConsoleProvider";
import { Brand } from "./Brand";
import { TopBar } from "./TopBar";
import { NavRail } from "./NavRail";

export function Shell({ children }) {
  const { hydrated } = useConsole();
  const [navOpen, setNavOpen] = useState(false);

  // No auth gate — the console is open so reviewers land straight in. (The branded
  // sign-in still lives in ./Login and can be re-enabled in a real deployment.)
  if (!hydrated) return <div className="shell-boot" aria-hidden="true" />;

  return (
    <div className="shell">
      <div className="shell-brandcell"><Brand /></div>
      <header className="shell-topbar"><TopBar onMenu={() => setNavOpen(true)} /></header>
      <div className={`shell-rail ${navOpen ? "open" : ""}`}>
        <NavRail onNavigate={() => setNavOpen(false)} />
      </div>
      {navOpen && <div className="rail-scrim" onClick={() => setNavOpen(false)} />}
      <main className="shell-main">{children}</main>
    </div>
  );
}
