import { Link, useLocation } from 'react-router-dom';

export function Nav() {
  const { pathname } = useLocation();

  const links = [
    { to: '/incidents', label: 'Incidents' },
    { to: '/architecture', label: 'Architecture' },
  ];

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'rgba(8,11,18,0.85)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div
        className="container row"
        style={{ height: 58, justifyContent: 'space-between', gap: 16 }}
      >
        <Link to="/" className="row" style={{ gap: 10 }}>
          <span
            aria-hidden
            style={{
              width: 26,
              height: 26,
              borderRadius: 7,
              background: 'linear-gradient(135deg, var(--primary), #a78bfa)',
              display: 'grid',
              placeItems: 'center',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            ⏱
          </span>
          <span style={{ fontWeight: 600, fontSize: 15 }}>
            AI Incident Replay
          </span>
        </Link>

        <nav className="row" style={{ gap: 4 }}>
          {links.map((l) => {
            const active = pathname.startsWith(l.to);
            return (
              <Link
                key={l.to}
                to={l.to}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 13.5,
                  color: active ? 'var(--text)' : 'var(--text-2)',
                  background: active ? 'var(--panel-2)' : 'transparent',
                  transition: 'all 0.16s var(--ease)',
                }}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}