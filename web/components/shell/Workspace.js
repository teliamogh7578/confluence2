export function WsHeader({ eyebrow, title, sub, actions }) {
  return (
    <header className="ws-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p className="ws-sub">{sub}</p>}
      </div>
      {actions && <div className="ws-actions">{actions}</div>}
    </header>
  );
}
