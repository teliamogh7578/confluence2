"use client";
// ConsoleProvider - the single source of global console state.
// Holds the loaded data, the role lens, map/filter selections, the active
// inspected entity, and the persisted "actions" (truck assignments, work-order
// status, plate flags). Everything that should feel stateful lives here and is
// mirrored to localStorage so it survives reloads - no backend.

import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";

const ConsoleContext = createContext(null);
export const useConsole = () => useContext(ConsoleContext);

export const ROLES = {
  dispatcher: { label: "Dispatcher", home: "/", blurb: "Control room - today's fleet order" },
  planner: { label: "Planner", home: "/", blurb: "DULT - chronic zones & structural fixes" },
  commissioner: { label: "Commissioner", home: "/", blurb: "Executive - city KPIs & proof" },
};

const LS_KEY = "astram.console.v2";
const get = (p) => fetch(p).then((r) => r.json());

// keys that persist across reloads
const PERSIST = ["officer", "role", "metric", "limit", "area", "assignments", "orderStatus", "flags"];

const DEFAULTS = {
  officer: null, // { id, role } once signed in (demo auth, client-only)
  role: "dispatcher",
  metric: "impact",
  limit: 150,
  area: "all",
  assignments: {}, // { [unit]: crewName }
  orderStatus: {}, // { [cell_id]: { status, assignee } }
  flags: {}, // { [plate_hash]: true }
};

export function ConsoleProvider({ children }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(null); // { type, ...entity }
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState(DEFAULTS);

  // hydrate persisted state (client only)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setState((s) => ({ ...s, ...JSON.parse(raw) }));
    } catch {}
    setHydrated(true);
  }, []);

  // persist on change (after hydration so we don't clobber with defaults)
  useEffect(() => {
    if (!hydrated) return;
    try {
      const slim = Object.fromEntries(PERSIST.map((k) => [k, state[k]]));
      localStorage.setItem(LS_KEY, JSON.stringify(slim));
    } catch {}
  }, [state, hydrated]);

  // load the data contract once
  useEffect(() => {
    Promise.all([
      get("/data/meta.json"), get("/data/cells.json"), get("/data/backtest.json"),
      get("/data/deploy_plan.json"), get("/data/offenders.json"), get("/data/quality.json"),
      get("/data/work_orders_structural.json"), get("/data/work_orders_enforcement.json"),
      get("/data/waste_layer.json"), get("/data/bias.json"), get("/data/route.json"),
      get("/data/supply_fixes.json"), get("/data/pricing_plan.json"), get("/data/geo_context.json"),
    ])
      .then(([meta, cells, backtest, deploy, offenders, quality, structural, enforcement, waste, bias, route, supply, pricing, geo]) =>
        setData({ meta, cells, backtest, deploy, offenders, quality, structural, enforcement, waste, bias, route, supply, pricing, geo }))
      .catch((e) => { console.error("console data load failed", e); setLoadError(e); });
  }, []);

  const set = useCallback((key, val) =>
    setState((s) => ({ ...s, [key]: typeof val === "function" ? val(s[key]) : val })), []);

  // ---- action helpers (persisted) ----
  const assignUnit = useCallback((unit, crew) =>
    set("assignments", (a) => ({ ...a, [unit]: crew })), [set]);
  const clearAssignment = useCallback((unit) =>
    set("assignments", (a) => { const n = { ...a }; delete n[unit]; return n; }), [set]);
  const setOrderStatus = useCallback((id, status, assignee) =>
    set("orderStatus", (o) => ({ ...o, [id]: { status, assignee: assignee ?? o[id]?.assignee ?? null } })), [set]);
  const toggleFlag = useCallback((hash) =>
    set("flags", (f) => { const n = { ...f }; if (n[hash]) delete n[hash]; else n[hash] = true; return n; }), [set]);

  // ---- demo auth (client-only; credentials are not validated) ----
  const signIn = useCallback((id, roleKey) =>
    setState((s) => ({ ...s, officer: { id, role: roleKey }, role: roleKey })), []);
  const signOut = useCallback(() => setState((s) => ({ ...s, officer: null })), []);

  const value = useMemo(() => ({
    data, loadError, loading: !data && !loadError, hydrated,
    ...state,
    setRole: (r) => set("role", r),
    setMetric: (m) => set("metric", m),
    setLimit: (n) => set("limit", n),
    setArea: (a) => set("area", a),
    selected, setSelected,
    assignUnit, clearAssignment, setOrderStatus, toggleFlag,
    signIn, signOut,
  }), [data, loadError, hydrated, state, selected, set, assignUnit, clearAssignment, setOrderStatus, toggleFlag, signIn, signOut]);

  return <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>;
}
