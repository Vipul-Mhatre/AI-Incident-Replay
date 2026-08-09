import { useState } from 'react';
import type { Analysis } from '../types';
import { Spinner } from './States';

interface Props {
  analysis: Analysis | null;
  loading: boolean;
  degraded?: boolean;
  degradedReason?: string;
  onAnalyze: () => void;
  onJumpToEvent: (eventId: string) => void;
  onShowEvidence: () => void;
}

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 80 ? '#22c55e' : value >= 60 ? '#f59e0b' : '#fb923c';
  const segments = 20;
  const filled = Math.round((value / 100) * segments);

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="label">Confidence</span>
        <span className="mono" style={{ fontSize: 26, fontWeight: 700, color, lineHeight: 1 }}>
          {value}%
        </span>
      </div>
      <div className="row" style={{ gap: 3 }} aria-hidden>
        {Array.from({ length: segments }).map((_, i) => (
          <span
            key={i}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 2,
              background: i < filled ? color : 'var(--border)',
              transition: `background 0.3s var(--ease) ${i * 22}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function RootCausePanel({
  analysis,
  loading,
  degraded,
  degradedReason,
  onAnalyze,
  onJumpToEvent,
  onShowEvidence,
}: Props) {
  const [showAlternatives, setShowAlternatives] = useState(false);

  if (loading) {
    return (
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">AI Root Cause</h2>
        </div>
        <div className="panel-body col" style={{ gap: 14 }}>
          <Spinner label="Correlating events and analyzing causality…" />
          <div className="skeleton" style={{ height: 12, width: '85%' }} />
          <div className="skeleton" style={{ height: 12, width: '70%' }} />
          <div className="skeleton" style={{ height: 8, width: '100%' }} />
        </div>
      </section>
    );
  }

  if (!analysis) {
    return (
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">AI Root Cause</h2>
        </div>
        <div className="panel-body col" style={{ gap: 14, alignItems: 'flex-start' }}>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            No analysis has been run for this incident yet. The correlation engine will rank the
            evidence before the model reasons over it.
          </p>
          <button className="btn btn-primary" onClick={onAnalyze}>
            Run root cause analysis
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" style={{ borderColor: 'rgba(108,99,255,0.28)' }}>
      <div className="panel-header">
        <h2 className="panel-title">AI Root Cause</h2>
        <div className="row" style={{ gap: 8 }}>
          <span className="badge badge-info mono" title={`Model: ${analysis.model}`}>
            {analysis.model.split(':')[0]}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={onAnalyze}>
            Re-analyze
          </button>
        </div>
      </div>

      <div className="panel-body col" style={{ gap: 20 }}>
        {degraded && (
          <div
            className="row"
            style={{
              gap: 10,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'rgba(245,158,11,0.08)',
              border: '1px solid rgba(245,158,11,0.25)',
              fontSize: 13,
            }}
          >
            <span className="badge badge-high">Degraded</span>
            <span className="muted">
              {degradedReason ?? 'Model unavailable — showing deterministic correlation analysis.'}
            </span>
          </div>
        )}

        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6 }}>{analysis.rootCause}</p>

        <ConfidenceBar value={analysis.confidence} />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 12,
          }}
        >
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Evidence</span>
            <span className="mono" style={{ fontSize: 18, fontWeight: 700 }}>
              {analysis.evidence.length} events
            </span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Causal hops</span>
            <span className="mono" style={{ fontSize: 18, fontWeight: 700 }}>
              {analysis.causalChain.length}
            </span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Alternatives</span>
            <span className="mono" style={{ fontSize: 18, fontWeight: 700 }}>
              {analysis.alternativeHypotheses.length}
            </span>
          </div>
        </div>

        <div className="col" style={{ gap: 4 }}>
          <span className="label">Impact</span>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {analysis.impact}
          </p>
        </div>

        {/* Evidence: AI conclusion -> evidence -> raw event */}
        <div className="col" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="label">Why we think this</span>
            <button className="btn btn-ghost btn-sm" onClick={onShowEvidence}>
              Show evidence graph →
            </button>
          </div>

          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {analysis.evidence.map((ev, i) => (
              <li key={`${ev.eventId}-${i}`}>
                <button
                  onClick={() => onJumpToEvent(ev.eventId)}
                  title="Jump to this event on the timeline"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '22px 1fr auto',
                    gap: 12,
                    alignItems: 'center',
                    width: '100%',
                    textAlign: 'left',
                    background: 'var(--bg-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '10px 12px',
                    color: 'inherit',
                    transition: 'all 0.16s var(--ease)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border-strong)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border)';
                  }}
                >
                  <span className="mono dim" style={{ fontSize: 12 }}>
                    {i + 1}.
                  </span>
                  <span className="col" style={{ gap: 3 }}>
                    <span style={{ fontSize: 13.5 }}>{ev.description}</span>
                    <span className="label" style={{ fontSize: 10 }}>
                      {ev.type} signal
                    </span>
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: ev.strength >= 80 ? '#22c55e' : ev.strength >= 60 ? '#f59e0b' : '#fb923c',
                    }}
                  >
                    {Math.round(ev.strength)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* Alternative hypotheses */}
        {analysis.alternativeHypotheses.length > 0 && (
          <div className="col" style={{ gap: 10 }}>
            <button
              className="row"
              onClick={() => setShowAlternatives((v) => !v)}
              aria-expanded={showAlternatives}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: 'var(--text-2)',
                gap: 8,
              }}
            >
              <span className="label">Alternative hypotheses</span>
              <span aria-hidden style={{ fontSize: 11 }}>
                {showAlternatives ? '▲' : '▼'}
              </span>
            </button>

            {showAlternatives && (
              <div className="col" style={{ gap: 8 }}>
                {analysis.alternativeHypotheses.map((alt, i) => (
                  <div
                    key={i}
                    className="col"
                    style={{
                      gap: 5,
                      padding: '10px 12px',
                      background: 'var(--bg-alt)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 500 }}>{alt.hypothesis}</span>
                      <span className="mono dim" style={{ fontSize: 12, fontWeight: 700 }}>
                        {Math.round(alt.confidence)}%
                      </span>
                    </div>
                    <span className="dim" style={{ fontSize: 12.5 }}>
                      Less likely: {alt.reasonRejected}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {analysis.missingInformation.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="label">Missing information</span>
            <ul className="dim" style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
              {analysis.missingInformation.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}