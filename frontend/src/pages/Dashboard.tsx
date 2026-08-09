import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../utils/api';
import type { Incident } from '../types';
import { IncidentCard } from '../components/IncidentCard';
import { SimulateIncident } from '../components/SimulateIncident';
import { SkeletonCard, EmptyState, ErrorState } from '../components/States';

type Filter = 'all' | 'active' | 'resolved';

export function Dashboard() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listIncidents();
      setIncidents(res.incidents);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load incidents');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === 'active') {
      return incidents.filter((i) => i.status === 'active' || i.status === 'investigating');
    }
    if (filter === 'resolved') {
      return incidents.filter((i) => i.status === 'resolved' || i.status === 'closed');
    }
    return incidents;
  }, [incidents, filter]);

  const stats = useMemo(() => {
    const active = incidents.filter((i) => i.status === 'active' || i.status === 'investigating');
    const identified = incidents.filter((i) => (i.confidence ?? 0) >= 80);
    return {
      total: incidents.length,
      active: active.length,
      critical: incidents.filter((i) => i.severity === 'critical').length,
      identified: identified.length,
    };
  }, [incidents]);

  return (
    <main className="container" style={{ padding: '32px 24px 72px' }}>
      <div className="row wrap" style={{ justifyContent: 'space-between', gap: 16, marginBottom: 24 }}>
        <div className="col" style={{ gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: '-0.01em' }}>
            Incidents
          </h1>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Select an incident to replay its reconstruction.
          </p>
        </div>

        <div
          className="row"
          role="group"
          aria-label="Filter incidents"
          style={{
            gap: 2,
            background: 'var(--bg-alt)',
            border: '1px solid var(--border)',
            borderRadius: 9,
            padding: 3,
          }}
        >
          {(['all', 'active', 'resolved'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              style={{
                border: 'none',
                background: filter === f ? 'var(--panel-2)' : 'transparent',
                color: filter === f ? 'var(--text)' : 'var(--text-2)',
                padding: '6px 14px',
                borderRadius: 7,
                fontSize: 13,
                fontWeight: 500,
                textTransform: 'capitalize',
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 12,
          marginBottom: 24,
        }}
      >
        {[
          ['Total', stats.total, 'var(--text)'],
          ['Active', stats.active, '#f59e0b'],
          ['Critical', stats.critical, '#ef4444'],
          ['Root cause identified', stats.identified, '#22c55e'],
        ].map(([label, value, color]) => (
          <div key={label as string} className="panel" style={{ padding: '14px 16px' }}>
            <div className="col" style={{ gap: 2 }}>
              <span className="mono" style={{ fontSize: 26, fontWeight: 700, color: color as string, lineHeight: 1.1 }}>
                {loading ? '—' : (value as number)}
              </span>
              <span className="label" style={{ fontSize: 10 }}>
                {label as string}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(280px, 340px)',
          gap: 24,
          alignItems: 'start',
        }}
        className="dash-grid"
      >
        <div className="col" style={{ gap: 14 }}>
          {loading && (
            <>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </>
          )}

          {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}

          {!loading && !error && filtered.length === 0 && (
            <EmptyState
              title="No incidents match this filter"
              description="Try a different filter, or simulate an incident to generate one now."
              action={
                <button className="btn btn-sm" onClick={() => setFilter('all')}>
                  Show all
                </button>
              }
            />
          )}

          {!loading &&
            !error &&
            filtered.map((incident) => <IncidentCard key={incident.id} incident={incident} />)}
        </div>

        <div className="col" style={{ gap: 16, position: 'sticky', top: 78 }}>
          <SimulateIncident onCreated={() => void load()} />
        </div>
      </div>

      <style>{`
        @media (max-width: 940px) {
          .dash-grid {
            grid-template-columns: 1fr !important;
          }
          .dash-grid > div:last-child {
            position: static !important;
          }
        }
      `}</style>
    </main>
  );
}