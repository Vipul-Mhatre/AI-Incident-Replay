import { useState } from 'react';
import type { RecommendedAction } from '../types';
import { useToast } from './Toast';

interface Props {
  actions: RecommendedAction[];
  reason?: string;
}

const PRIORITY_BADGE: Record<string, string> = {
  immediate: 'badge-critical',
  high: 'badge-high',
  medium: 'badge-medium',
  low: 'badge-low',
};

const RISK_COLOR: Record<string, string> = {
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#ef4444',
};

export function Remediation({ actions, reason }: Props) {
  const toast = useToast();
  const [prepared, setPrepared] = useState<Set<number>>(new Set());

  if (actions.length === 0) {
    return null;
  }

  const prepare = (i: number, action: string) => {
    setPrepared((s) => new Set(s).add(i));
    toast.push(
      'info',
      `Rollback plan prepared for review: "${action}". Nothing has been executed — approval is required.`
    );
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Recommended action</h2>
        <span className="badge badge-info">human approval required</span>
      </div>

      <div className="panel-body col" style={{ gap: 16 }}>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {actions.map((a, i) => (
            <li
              key={i}
              className="col"
              style={{
                gap: 8,
                padding: '12px 14px',
                background: 'var(--bg-alt)',
                border: '1px solid var(--border)',
                borderRadius: 10,
              }}
            >
              <div className="row wrap" style={{ gap: 10, justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 10, minWidth: 0 }}>
                  <span className="mono dim" style={{ fontSize: 12 }}>
                    {i + 1}.
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{a.action}</span>
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span className={`badge ${PRIORITY_BADGE[a.priority] ?? 'badge-info'}`}>
                    {a.priority}
                  </span>
                  <span
                    className="badge"
                    style={{
                      background: `${RISK_COLOR[a.risk]}1a`,
                      color: RISK_COLOR[a.risk],
                      borderColor: `${RISK_COLOR[a.risk]}40`,
                    }}
                  >
                    risk: {a.risk}
                  </span>
                </span>
              </div>

              <span className="muted" style={{ fontSize: 13, paddingLeft: 24 }}>
                <span className="label" style={{ marginRight: 6 }}>
                  Why
                </span>
                {a.reason}
              </span>

              <div className="row" style={{ gap: 8, paddingLeft: 24 }}>
                <button
                  className="btn btn-sm"
                  onClick={() => prepare(i, a.action)}
                  disabled={prepared.has(i)}
                >
                  {prepared.has(i) ? '✓ Prepared for review' : 'Prepare action'}
                </button>
              </div>
            </li>
          ))}
        </ol>

        {reason && (
          <p className="dim" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>
            {reason}
          </p>
        )}

        <div
          className="row"
          style={{
            gap: 10,
            padding: '10px 12px',
            background: 'rgba(34,197,94,0.05)',
            border: '1px solid rgba(34,197,94,0.2)',
            borderRadius: 8,
            fontSize: 12.5,
          }}
        >
          <span aria-hidden style={{ color: '#22c55e' }}>
            ⛊
          </span>
          <span className="muted">
            This system never executes production changes. Actions are prepared as plans for a human
            to approve and run.
          </span>
        </div>
      </div>
    </section>
  );
}