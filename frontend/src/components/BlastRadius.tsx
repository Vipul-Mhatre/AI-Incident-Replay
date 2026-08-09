import type { BlastRadius as BlastRadiusData } from '../types';
import { compactNumber, pct } from '../utils/format';
import { severityColor } from '../utils/eventTypes';

interface Props {
  data?: BlastRadiusData;
  durationLabel: string;
}

export function BlastRadius({ data, durationLabel }: Props) {
  if (!data) {
    return (
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Blast radius</h2>
        </div>
        <div className="panel-body">
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Impact has not been quantified for this incident.
          </p>
        </div>
      </section>
    );
  }

  const riskColor =
    data.revenueRisk === 'high' ? '#ef4444' : data.revenueRisk === 'medium' ? '#f59e0b' : '#22c55e';

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Blast radius</h2>
        <span className="badge badge-info" title="Figures derived from seeded demo telemetry">
          demo data
        </span>
      </div>

      <div className="panel-body col" style={{ gap: 18 }}>
        <div className="col" style={{ gap: 8 }}>
          <span className="label">Affected services</span>
          {data.affectedServices.map((s) => {
            const color = severityColor(s.severity);
            return (
              <div key={s.serviceName} className="row" style={{ gap: 12 }}>
                <span
                  aria-hidden
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    background: color,
                    flexShrink: 0,
                    animation: s.severity === 'critical' ? 'pulseRing 2s infinite' : undefined,
                  }}
                />
                <span className="mono" style={{ fontSize: 13, width: 130, flexShrink: 0 }}>
                  {s.serviceName}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 6,
                    background: 'var(--border)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(s.errorRate * 2.5, 100)}%`,
                      background: color,
                      transition: 'width 0.6s var(--ease)',
                    }}
                  />
                </div>
                <span className="mono" style={{ fontSize: 12, width: 52, textAlign: 'right', color }}>
                  {pct(s.errorRate)}
                </span>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: 12,
            paddingTop: 4,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Requests affected</span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
              {pct(data.requestsAffectedPercent)}
            </span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Users affected</span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
              {compactNumber(data.usersAffected)}
            </span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Duration</span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
              {durationLabel}
            </span>
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="label">Revenue risk</span>
            <span
              className="mono"
              style={{ fontSize: 22, fontWeight: 700, color: riskColor, textTransform: 'capitalize' }}
            >
              {data.revenueRisk}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}