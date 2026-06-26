"use client";
import { IconButton, Icon } from "../ui";
import { useConsole } from "../../context/ConsoleProvider";
import { RoleSwitcher } from "./RoleSwitcher";
import { Brand } from "./Brand";

export function TopBar({ onMenu }) {
  const { data, officer, signOut } = useConsole();
  return (
    <div className="topbar">
      <IconButton icon="menu" label="Open menu" className="menu-btn" onClick={onMenu} />
      <Brand className="topbar-brand" />
      <span className="ctx hide-sm">
        <span className="badge info" style={{ background: "var(--surface-2)", color: "var(--text-2)" }}>All Bengaluru</span>
      </span>
      <span className="ctx hide-sm">
        Study period · {data ? data.meta.data_range : "…"}
      </span>
      <span className="grow" />
      <span className="live"><span className="dot" />Live</span>
      <RoleSwitcher />
      {officer && (
        <button className="signout" onClick={signOut} title={`Signed in as ${officer.id} — sign out`}>
          <Icon name="logout" size={15} />
          <span className="hide-sm mono">{officer.id}</span>
        </button>
      )}
    </div>
  );
}
