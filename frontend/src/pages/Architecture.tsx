import { useEffect, useState } from 'react';
import { api } from '../utils/api';

interface Health {
  status: string;
  checks: Record<string, { status: string; detail?: string }>;
}

/**
 * Diagrams are authored as Mermaid in /docs and pre-rendered to themed SVG at
 * build time (`npm run diagrams`). Shipping the Mermaid runtime instead would
 * add ~3.5 MB of diagram engines to a tool that needs to load fast mid-incident.
 */
const TABS = [
  {
    key: 'topology',
    label: 'Deployment topology',
    caption:
      'Three Zerops services. The SPA is served by the API runtime, so there is one origin and no CORS in production.',
    src: '/architecture.svg',
    mmd: '/architecture.mmd',
    source: 'docs/architecture.mmd',
    alt: 'Deployment topology showing the api, db and cache services inside a Zerops project.',
  },
  {
    key: 'pipeline',
    label: 'Analysis pipeline',
    caption:
      'Correlation runs before the model. Every path that can fail routes to the deterministic fallback rather than an empty state.',
    src: '/analysis-pipeline.svg',
    mmd: '/analysis-pipeline.mmd',
    source: 'docs/analysis-pipeline.mmd',
    alt: 'Flowchart of the incident analysis pipeline from correlation scoring through LLM validation to persistence.',
  },
  {
    key: 'data',
    label: 'Data model',
    caption:
      'Six related tables. This relational depth is the reason PostgreSQL is the system of record rather than a document store.',
    src: '/data-model.svg',
    mmd: '/data-model.mmd',
    source: 'docs/data-model.mmd',
    alt: 'Entity relationship diagram of the incidents, events, metrics, deployments, config changes and analyses tables.',
  },
] as const;

function StatusDot({ status }: { status: string }) {
  const color = status === 'ok' ? '#22c55e' : status === 'degraded' ? '#f59e0b' : '#ef4444';
  return (
    <span
      aria-label={status}
      style={{ width: 8, height: 8, borderRadius: '50%', background: color, display: 'inline-block' }}
    />
  );
}

export function Architecture() {
  const [health, setHealth] = useState<Health | null>(null);
  const [tab, setTab] = useState<string>(TABS[0].key);
  const [showSource, setShowSource] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const active = TABS.find((t) => t.key === tab) ?? TABS[0];

  // Fetch the Mermaid source on demand so it never costs anything up front.
  useEffect(() => {
    if (!showSource) return;
    let cancelled = false;
    setSource(null);

    fetch(active.mmd)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => {
        if (!cancelled) setSource(text);
      })
      .catch(() => {
        if (!cancelled) setSource('Source unavailable. See ' + active.source);
      });

    return () => {
      cancelled = true;
    };
  }, [showSource, active.mmd, active.source]);

  useEffect(() => {
    setCopied(false);
  }, [tab]);

  const copySource = async () => {
    if (!source) return;
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the source is already visible to select manually */
    }
  };

  return (
    <main className="container" style={{ padding: '32px 24px 72px' }}>
      <div className="col" style={{ gap: 6, marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Architecture</h1>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Zerops is not just where this runs. It is the source of the operational signal being
          reconstructed.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.35fr) minmax(280px, 1fr)',
          gap: 20,
          alignItems: 'start',
        }}
        className="arch-grid"
      >
        <section className="panel">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h2 className="panel-title">Diagrams</h2>
            <div
              className="row"
              role="tablist"
              aria-label="Architecture diagrams"
              style={{
                gap: 2,
                background: 'var(--bg-alt)',
                border: '1px solid var(--border)',
                borderRadius: 9,
                padding: 3,
              }}
            >
              {TABS.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  style={{
                    border: 'none',
                    background: tab === t.key ? 'var(--panel-2)' : 'transparent',
                    color: tab === t.key ? 'var(--text)' : 'var(--text-2)',
                    padding: '6px 12px',
                    borderRadius: 7,
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-body col" style={{ gap: 14 }}>
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
              {active.caption}
            </p>
            <div style={{ overflowX: 'auto', display: 'grid', justifyItems: 'center' }}>
              <img
                key={active.key}
                src={active.src}
                alt={active.alt}
                loading="lazy"
                style={{ maxWidth: '100%', height: 'auto' }}
              />
            </div>
            <div
              className="row wrap"
              style={{
                gap: 10,
                justifyContent: 'space-between',
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
              }}
            >
              <span className="dim" style={{ fontSize: 11.5 }}>
                Authored as Mermaid · <span className="mono">{active.source}</span>
              </span>
              <div className="row" style={{ gap: 6 }}>
                {showSource && source && (
                  <button className="btn btn-ghost btn-sm" onClick={copySource}>
                    {copied ? '✓ Copied' : 'Copy'}
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  onClick={() => setShowSource((v) => !v)}
                  aria-expanded={showSource}
                >
                  {showSource ? 'Hide source' : 'View Mermaid source'}
                </button>
              </div>
            </div>

            {showSource && (
              <pre
                className="mono"
                style={{
                  margin: 0,
                  padding: '14px 16px',
                  background: 'var(--bg-alt)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  fontSize: 11.5,
                  lineHeight: 1.6,
                  color: 'var(--text-2)',
                  overflowX: 'auto',
                  maxHeight: 420,
                }}
              >
                {source ?? 'Loading…'}
              </pre>
            )}
          </div>
        </section>

        <div className="col" style={{ gap: 20 }}>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Live service health</h2>
            </div>
            <div className="panel-body col" style={{ gap: 12 }}>
              {!health && <span className="dim" style={{ fontSize: 13 }}>Checking…</span>}
              {health &&
                Object.entries(health.checks).map(([name, check]) => (
                  <div key={name} className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
                    <span className="row" style={{ gap: 8 }}>
                      <StatusDot status={check.status} />
                      <span className="mono" style={{ fontSize: 13 }}>
                        {name}
                      </span>
                    </span>
                    <span className="dim" style={{ fontSize: 11.5, textAlign: 'right' }}>
                      {check.detail ?? check.status}
                    </span>
                  </div>
                ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Zerops services</h2>
            </div>
            <div className="panel-body col" style={{ gap: 14 }}>
              {[
                {
                  name: 'api · nodejs@20',
                  why: 'Hosts the API, correlation engine and AI pipeline. Serves the built SPA from the same runtime — one service, one origin.',
                },
                {
                  name: 'db · postgresql@16',
                  why: 'System of record. Six related tables with foreign keys, JSONB metadata and time-range queries across the incident window.',
                },
                {
                  name: 'cache · valkey@7.2',
                  why: 'Caches assembled incident payloads at 60s TTL. Strictly an optimisation — the API falls back to direct Postgres reads.',
                },
              ].map((s) => (
                <div key={s.name} className="col" style={{ gap: 3 }}>
                  <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                    {s.name}
                  </span>
                  <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    {s.why}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-header">
          <h2 className="panel-title">Why correlate before prompting</h2>
        </div>
        <div className="panel-body col" style={{ gap: 12 }}>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>
            Handing thousands of raw events to a model produces confident nonsense. Instead, a
            deterministic engine scores every event against the observed failure on five axes —
            temporal proximity, causal plausibility from an SRE domain matrix, service dependency
            distance, anomaly magnitude versus baseline, and whether anything actually changed.
            Only the ranked evidence reaches the model.
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>
            The response is then validated against a strict schema, stripped of any event ID the
            model invented, and softened where it asserts causation as settled fact. If every
            provider fails, the correlation engine alone produces the analysis — the product never
            shows an empty state during an incident.
          </p>
        </div>
      </section>

      <style>{`
        @media (max-width: 940px) {
          .arch-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </main>
  );
}