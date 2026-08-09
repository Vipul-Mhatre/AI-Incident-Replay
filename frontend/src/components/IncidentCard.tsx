import { Link } from 'react-router-dom';
import type { Incident } from '../types';
import { clockTime, duration, timeAgo, shortDate } from '../utils/format';

const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  investigating: 'Investigating',
  resolved: 'Resolved',
  closed: 'Closed',
};

function rootCauseStatus(incident: Incident): { label: string; color: string } {
  if (incident.confidence === undefined || incident.confidence === null) {
    return { label: 'Under investigation', color: '#64748b' };
  }
  if (incident.confidence >= 80) return { label: 'Root cause identified', color: '#22c55e' };
  if (incident.confidence >= 55) return { label: 'Possible root cause', color: '#f59e0b' };
  return { label: 'Low confidence hypothesis', color: '#fb923c' };
}

export function IncidentCard({ incident }: { incident: Incident }) {
  const rc = rootCauseStatus(incident);
  const isLive = incident.status === 'active' || incident.status === 'investigating';

  return (
    <Link
      to={`/incidents/${incident.id}`}
      className="panel"
      style={{
        display: 'grid',
        gap: 14,
        padding: 18,
        transition: 'all 0.18s var(--ease)',
        borderLeft: `3px solid ${
          incident.severity === 'critical'
            ? '#ef4444'
            : incident.severity === 'high'
              ? '#f59e0b'
              : incident.severity === 'medium'
                ? '#38bdf8'
                : '#22c55e'
        }`,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = 'var(--border-strong)';
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'var(--border)';
        e.currentTarget.style.transform = 'none';
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
        <span className="mono dim" style={{ fontSize: 11, letterSpacing: '0.08em' }}>
          {shortDate(incident.startedAt)} · {incident.serviceName}
        </span>
        <span className={`badge badge-${incident.severity}`}>{incident.severity}</span>
      </div>

      <div className="col" style={{ gap: 6 }}>
        <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 600, lineHeight: 1.35 }}>
          {incident.title}
        </h3>
        <div className="row wrap mono dim" style={{ gap: 8, fontSize: 12 }}>
          <span>{clockTime(incident.startedAt)}</span>
          <span aria-hidden>→</span>
          <span>{incident.resolvedAt ? clockTime(incident.resolvedAt) : 'ongoing'}</span>
          <span aria-hidden>·</span>
          <span>{duration(incident.startedAt, incident.resolvedAt)}</span>
        </div>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
        <span className="row" style={{ gap: 8 }}>
          <span
            aria-hidden
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: rc.color,
              animation: isLive ? 'pulseRing 2.2s infinite' : undefined,
            }}
          />
          <span style={{ fontSize: 13, color: rc.color, fontWeight: 500 }}>{rc.label}</span>
        </span>

        {incident.confidence !== undefined && incident.confidence !== null && (
          <span className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
            {Math.round(incident.confidence)}%
          </span>
        )}
      </div>

      <div
        className="row"
        style={{
          justifyContent: 'space-between',
          paddingTop: 12,
          borderTop: '1px solid var(--border)',
        }}
      >
        <span className="dim" style={{ fontSize: 11.5 }}>
          {STATUS_LABEL[incident.status]} · {incident.eventCount ?? 0} events
        </span>
        <span className="dim" style={{ fontSize: 11.5 }}>
          {timeAgo(incident.startedAt)}
        </span>
      </div>
    </Link>
  );
}