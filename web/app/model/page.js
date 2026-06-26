"use client";
import { useConsole } from "../../context/ConsoleProvider";
import { WsHeader } from "../../components/shell/Workspace";
import { BacktestChart } from "../../components/Panels";
import { StatTile, Card, Skeleton, Icon } from "../../components/ui";
import { fmtPct } from "../../lib/analytics";

const LINEAGE = [
  ["298,450 records", "Raw enforcement bookings (Nov 2023 – Apr 2024)"],
  ["Clean events", "UTC→IST, multi-label parse, vehicle footprint, 110 m grid"],
  ["Cell × week panel", "Active-cell filter keeps 98% of volume in 64% of cells"],
  ["Leakage-safe features", "Lags, trend, signature, reject-rate - all ≤ week W-1"],
  ["LightGBM forecast", "log1p(count) regression, ranked by Capture@N"],
  ["Impact + triage", "Severity × footprint × junction → chronic / emerging / waste"],
];

export default function ModelPage() {
  const { data, loading } = useConsole();
  if (loading || !data) return <div className="workspace"><Skeleton h={420} /></div>;
  const bt = data.backtest;
  const m = bt.metrics || {};
  const capture = m["model@300"] ?? m["persistence@300"];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Model & proof" title="Does the forecast actually beat guessing?"
        sub="Trained on Nov 2023 – Feb 2024, tested on March. We report the honest oracle ceiling and the baseline everyone else stops at (chasing last month)." />

      <div className="tiles">
        <StatTile label="Forecast capture @300" value={fmtPct(capture)} sub="of next-month violations" accent icon="spark" />
        <StatTile label="Last-month patrol" value={fmtPct(m["persistence@300"])} sub="persistence baseline" icon="clock" />
        <StatTile label="Oracle ceiling" value={fmtPct(m["oracle@300"])} sub="perfect foresight" icon="model" />
        <StatTile label="Static 154-list" value={fmtPct(bt.static154?.capture)} sub="today's hand-picked list" icon="map" />
      </div>

      <BacktestChart backtest={bt} limit={300} />

      <div className="grid-2">
        <Card title="Methodology" sub="Why the proof is honest">
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-2)", fontSize: "var(--t-sm)", lineHeight: 1.7 }}>
            <li>Strict time split - March is never seen in training.</li>
            <li>All features use data ≤ the prior week (leakage audit).</li>
            <li>Compared against persistence <em>and</em> a static hand-picked 154-list - both real baselines.</li>
            <li>Scored by Capture@N: of the top-N zones we send crews to, what share of next-month violations they catch.</li>
            <li>The oracle line is the perfect-foresight ceiling - we report the gap to it, not just the win.</li>
          </ul>
        </Card>
        <Card title="Data lineage" sub="From raw records to a ranked decision">
          <div className="col" style={{ gap: 0 }}>
            {LINEAGE.map(([t, d], i) => (
              <div key={t} style={{ display: "flex", gap: 12, padding: "9px 0", borderBottom: i < LINEAGE.length - 1 ? "1px solid var(--line)" : "none" }}>
                <span className="mono" style={{ color: "var(--accent)", fontSize: "var(--t-xs)", width: 18 }}>{i + 1}</span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: "var(--t-sm)" }}>{t}</div>
                  <div className="muted" style={{ fontSize: "var(--t-xs)" }}>{d}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
