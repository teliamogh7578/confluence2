"use client";
import { useConsole } from "../../context/ConsoleProvider";
import { WsHeader } from "../../components/shell/Workspace";
import { QualityPanel } from "../../components/M5";
import { Card, Skeleton } from "../../components/ui";
import { fmtPct } from "../../lib/analytics";

export default function QualityPage() {
  const { data, loading } = useConsole();
  if (loading || !data) return <div className="workspace"><Skeleton h={420} /></div>;
  const q = data.quality;

  const card = [
    ["Target", q.target],
    ["Model", q.model],
    ["AUC", q.auc?.toFixed(3)],
    ["Validation split", `train ${q.train_period} · test ${q.test_period}`],
    ["Base reject rate", fmtPct(q.base_reject_rate)],
    ["Why moderate AUC", "Rejection is largely driven by factors not in the data - photo legibility, field completeness, adjudicator discretion. We lead on the drivers + the triage lift, not the score. An AUC >0.85 here would signal leakage."],
  ];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Booking quality" title="Booking quality & QC waste"
        sub="About a quarter of validated bookings are rejected at QC - wasted officer effort. The model flags likely-rejects so reviewers triage the riskiest first; the drivers show what to fix in the booking flow." />
      <QualityPanel data={q} />
      <Card title="Model card" sub="How to read this">
        <dl style={{ display: "grid", gridTemplateColumns: "minmax(140px, 200px) 1fr", gap: "10px 20px", margin: 0 }}>
          {card.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt className="muted" style={{ fontSize: "var(--t-sm)" }}>{k}</dt>
              <dd style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-2)", lineHeight: 1.55 }}>{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
