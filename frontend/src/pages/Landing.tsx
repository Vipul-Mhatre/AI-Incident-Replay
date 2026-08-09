import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../utils/api';
import type { Incident } from '../types';

const DEMO_STEPS = [
  { time: '14:02:11', label: 'Deployment started', detail: 'payment-api v1.8.2', color: '#6c63ff' },
  { time: '14:02:34', label: 'DATABASE_URL changed', detail: 'environment variable', color: '#f59e0b' },
  { time: '14:02:41', label: 'Database errors ↑', detail: 'connection slots exhausted', color: '#38bdf8' },
  { time: '14:02:47', label: 'DB connections ↑', detail: '42 → 183 (4.3x)', color: '#38bdf8' },
  { time: '14:03:02', label: 'HTTP 500 spike', detail: '0.4% → 31%', color: '#ef4444' },
  { time: '14:03:18', label: 'Incident detected', detail: '5 correlated signals', color: '#ef4444' },
];

function AnimatedTimeline() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((s) => (s >= DEMO_STEPS.length ? 0 : s + 1));
    }, 1100);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className="panel"
      style={{ padding: 22, background: 'linear-gradient(180deg, var(--panel), var(--bg-alt))' }}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
        <span className="label">Incident replay</span>
        <span className="badge badge-critical">INC · critical</span>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
        {DEMO_STEPS.map((s, i) => {
          const visible = i < step;
          const isCurrent = i === step - 1;

          return (
            <li
              key={s.time}
              style={{
                display: 'grid',
                gridTemplateColumns: '68px 18px 1fr',
                gap: 10,
                alignItems: 'start',
                padding: '7px 8px',
                borderRadius: 8,
                background: isCurrent ? 'rgba(108,99,255,0.09)' : 'transparent',
                opacity: visible ? 1 : 0.18,
                transform: visible ? 'translateY(0)' : 'translateY(4px)',
                transition: 'all 0.45s var(--ease)',
              }}
            >
              <span className="mono dim" style={{ fontSize: 11.5, paddingTop: 2 }}>
                {s.time}
              </span>
              <span style={{ display: 'grid', justifyItems: 'center', position: 'relative' }}>
                <span
                  aria-hidden
                  style={{
                    width: 9,
                    height: 9,
                    marginTop: 5,
                    borderRadius: 2,
                    background: s.color,
                    boxShadow: isCurrent ? `0 0 0 4px ${s.color}30` : 'none',
                    transition: 'box-shadow 0.3s var(--ease)',
                  }}
                />
                {i < DEMO_STEPS.length - 1 && (
                  <span
                    aria-hidden
                    style={{
                      position: 'absolute',
                      top: 16,
                      bottom: -8,
                      width: 1,
                      background: 'var(--border-strong)',
                    }}
                  />
                )}
              </span>
              <span className="col" style={{ gap: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{s.label}</span>
                <span className="mono dim" style={{ fontSize: 11 }}>
                  {s.detail}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      <div
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: '1px solid var(--border)',
          opacity: step >= DEMO_STEPS.length ? 1 : 0.25,
          transition: 'opacity 0.5s var(--ease)',
        }}
      >
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <span className="label">AI root cause</span>
          <span className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#22c55e' }}>
            87%
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>
          Deployment v1.8.2 most likely rewrote <span className="mono">DATABASE_URL</span>,
          bypassing the connection pooler and saturating PostgreSQL.
        </p>
      </div>
    </div>
  );
}

export function Landing() {
  const navigate = useNavigate();
  const [demoId, setDemoId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listIncidents()
      .then((r) => {
        const withAnalysis =
          r.incidents.find((i: Incident) => (i.confidence ?? 0) >= 80) ?? r.incidents[0];
        setDemoId(withAnalysis?.id ?? null);
      })
      .catch(() => setDemoId(null));
  }, []);

  return (
    <main>
      <section className="container" style={{ padding: '72px 24px 56px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 0.95fr)',
            gap: 56,
            alignItems: 'center',
          }}
          className="hero-grid"
        >
          <div className="col" style={{ gap: 22 }}>
            <span className="badge badge-primary" style={{ alignSelf: 'flex-start' }}>
              git blame, but for production incidents
            </span>

            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(34px, 5vw, 54px)',
                lineHeight: 1.08,
                fontWeight: 700,
                letterSpacing: '-0.02em',
              }}
            >
              When production breaks,
              <br />
              <span
                style={{
                  background: 'linear-gradient(90deg, var(--primary), #a78bfa)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                replay the crime scene.
              </span>
            </h1>

            <p className="muted" style={{ margin: 0, fontSize: 17, maxWidth: 560, lineHeight: 1.6 }}>
              AI Incident Replay reconstructs incidents from deployments, configuration changes,
              logs, metrics and application events — then explains what most likely caused the
              failure, with evidence.
            </p>

            <div className="row wrap" style={{ gap: 12 }}>
              <button
                className="btn btn-primary btn-lg"
                onClick={() => (demoId ? navigate(`/incidents/${demoId}?autoplay=1`) : navigate('/incidents'))}
              >
                ▶ Replay Demo Incident
              </button>
              <Link to="/incidents" className="btn btn-lg">
                View all incidents
              </Link>
            </div>

            <div className="row wrap" style={{ gap: 22, paddingTop: 8 }}>
              {[
                ['Correlation', 'deterministic, pre-LLM'],
                ['Evidence', 'every claim is traceable'],
                ['No auto-remediation', 'human approval only'],
              ].map(([title, sub]) => (
                <div key={title} className="col" style={{ gap: 1 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>{title}</span>
                  <span className="dim" style={{ fontSize: 12 }}>
                    {sub}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <AnimatedTimeline />
        </div>
      </section>

      <section
        style={{ borderTop: '1px solid var(--border)', background: 'var(--bg-alt)' }}
      >
        <div className="container" style={{ padding: '48px 24px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 20,
            }}
          >
            {[
              {
                title: 'Most tools tell you what is broken',
                body: 'CPU 91%. Error rate 14%. Memory 73%. None of that says why.',
                tone: 'dim',
              },
              {
                title: 'This one tells you what changed',
                body: 'The correlation engine scores every event on temporal proximity, causal plausibility, dependency and anomaly strength before the model sees anything.',
                tone: 'normal',
              },
              {
                title: 'And proves it',
                body: 'Each conclusion links back to the raw events behind it. Low confidence forces alternative hypotheses.',
                tone: 'normal',
              },
            ].map((c) => (
              <div key={c.title} className="panel" style={{ padding: 20 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>{c.title}</h3>
                <p
                  className="muted"
                  style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, opacity: c.tone === 'dim' ? 0.72 : 1 }}
                >
                  {c.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <style>{`
        @media (max-width: 900px) {
          .hero-grid {
            grid-template-columns: 1fr !important;
            gap: 36px !important;
          }
        }
      `}</style>
    </main>
  );
}