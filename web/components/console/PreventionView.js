"use client";
import Link from "next/link";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct } from "../../lib/analytics";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Icon, Skeleton } from "../ui";

const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

export function PreventionView() {
  const { data, loading } = useConsole();
  if (loading || !data || !data.offenders) return <div className="workspace"><Skeleton h={440} /></div>;

  const off = data.offenders;
  const ladder = off.escalation_ladder || [];
  const s = off.summary || {};
  const chronic = data.supply?.n_chronic ?? (data.cells || []).filter((c) => c.klass === "chronic").length;
  const supMix = data.supply?.intervention_mix || {};
  const evening = data.bias?.blind_spot || {};
  const deploy = data.deploy?.summary || {};
  const k = data.deploy?.k ?? (data.deploy?.plan || []).length;
  const eveningProbe = deploy.daypart_mix?.["Evening-peak"] || 0;
  const worst = ladder[ladder.length - 1] || {};
  const maxViol = Math.max(...ladder.map((t) => t.violations), 1);
  const tclass = (i) => `t${Math.min(i, 3)}`;

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Prevention" title="Stop violations before they happen"
        sub="The first horizon — deter, pre-position, and eliminate the causes, instead of only catching violations after the fact. We have no post-action outcome data, so these are addressable volumes + prescribed actions, not 'violations prevented.'" />

      <div className="tiles">
        <StatTile label="From repeat offenders" value={fmtPct(s.repeat_volume_share, 0)} sub="of all violations — addressable by deterrence" accent icon="shield" />
        <StatTile label="Worst offenders" value={fmtInt(worst.n_plates)} sub={`${worst.tier || "21+"} violations each · ${fmtPct(worst.resident_share, 0)} resident`} icon="watch" />
        <StatTile label="Chronic spots to eliminate" value={fmtInt(chronic)} sub="recurring — structural fix stops them" accent icon="wrench" />
        <StatTile label="Evening blind spot" value={fmtPct(evening.evening_share, 2)} sub="near-zero enforcement — pre-position to deter" icon="clock" />
      </div>

      {/* Lever 1 — the escalation ladder */}
      <Card title="Lever 1 — Deter the repeat offenders"
        sub={`${fmtInt(s.n_repeat)} plates (${fmtPct(s.repeat_plate_share, 0)} of all) drive ${fmtPct(s.repeat_volume_share, 0)} of violations. Escalate by how often each re-offends — prevention at the source.`}>
        <div className="esc-ladder">
          {ladder.map((t, i) => (
            <div className={`esc-tier ${tclass(i)}`} key={t.tier}>
              <div className="et-tier">{t.tier}<span className="et-tier-l">violations</span></div>
              <div className="et-main">
                <div className="et-action">{t.action}</div>
                <div className="et-why">{t.rationale}</div>
                <div className="et-bar"><span style={{ width: `${(t.violations / maxViol * 100).toFixed(0)}%` }} /></div>
              </div>
              <div className="et-stats">
                <div className="es"><b>{fmtInt(t.n_plates)}</b><span>plates</span></div>
                <div className="es"><b>{fmtInt(t.violations)}</b><span>{fmtPct(t.volume_share, 1)} of city</span></div>
                <div className="es"><b>{fmtPct(t.resident_share, 0)}</b><span>resident</span></div>
              </div>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: "var(--t-sm)", lineHeight: 1.6, marginTop: 12 }}>
          Resident share <b>climbs with severity</b> ({ladder.map((t) => fmtPct(t.resident_share, 0)).join(" → ")}) — the worst
          repeat offenders are fixed-location, so the top tier flows into a <b>structural fix / permit condition</b> (Lever 3), not just a bigger fine.
          {" "}<Link href="/watchlist" className="lnk">See the plate watchlist →</Link>
        </p>
      </Card>

      <div className="two-col">
        {/* Lever 2 — proactive */}
        <Card title="Lever 2 — Pre-position to deter">
          <p style={{ fontSize: "var(--t-sm)", lineHeight: 1.6, color: "var(--text-2)" }}>
            Forecast tomorrow's hotspots and put units there <i>before</i> the violation — presence deters.
            <b> {fmtInt(k)} units</b> pre-positioned by impact, with <b>{fmtInt(eveningProbe)}</b> reserved to probe the
            {" "}<b>{fmtPct(evening.evening_share, 2)}</b> evening blind spot that today's dawn-to-noon enforcement never sees.
          </p>
          <div className="wrap-gap" style={{ marginTop: "var(--s-3)" }}>
            <Link href="/deployment" className="lnk">Deployment plan →</Link>
            <Link href="/bias" className="lnk">Coverage gap →</Link>
          </div>
        </Card>

        {/* Lever 3 — structural */}
        <Card title="Lever 3 — Eliminate the cause">
          <p style={{ fontSize: "var(--t-sm)", lineHeight: 1.6, color: "var(--text-2)" }}>
            Chronic spots recur every month because enforcement can't fix them. <b>{fmtInt(chronic)} chronic spots</b> are
            queued for structural elimination (designated bays, loading bays, resident permits, bollards) so they
            <b> stop recurring</b> — the permanent form of prevention.
          </p>
          <div className="wrap-gap" style={{ marginTop: "var(--s-3)" }}>
            {Object.entries(supMix).slice(0, 4).map(([k2, n]) => (
              <span key={k2} className="badge" style={{ background: "var(--surface-2)", color: "var(--text-2)" }}>{k2.split(" ")[0]} · {n}</span>
            ))}
          </div>
          <div style={{ marginTop: "var(--s-3)" }}><Link href="/supply" className="lnk">Supply fixes →</Link></div>
        </Card>
      </div>

      <div className="cd-note muted" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Icon name="alert" size={16} />
        <span>Honesty note: <code>closed_datetime</code> / <code>action_taken</code> are 100% null in the dataset, so we cannot prove a violation was prevented. Every number here is <b>addressable volume</b> + a prescribed action — the prevention <i>effect</i> needs forward instrumentation to measure.</span>
      </div>
    </div>
  );
}
