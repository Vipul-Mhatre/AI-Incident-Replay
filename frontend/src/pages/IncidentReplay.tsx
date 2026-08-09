import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../utils/api';
import type { Analysis, IncidentDetail } from '../types';
import { Timeline } from '../components/Timeline';
import { ReplayControls } from '../components/ReplayControls';
import { RootCausePanel } from '../components/RootCausePanel';
import { CausalityGraph } from '../components/CausalityGraph';
import { WhatChanged } from '../components/WhatChanged';
import { BlastRadius } from '../components/BlastRadius';
import { Remediation } from '../components/Remediation';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/States';
import { useToast } from '../components/Toast';
import { useReplay } from '../hooks/useReplay';
import { clockTime, duration, shortDate } from '../utils/format';

export function IncidentReplay() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const toast = useToast();

  const [data, setData] = useState<IncidentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [degraded, setDegraded] = useState<{ on: boolean; reason?: string }>({ on: false });
  const [activeEventId, setActiveEventId] = useState<string | null>(null);

  const evidenceRef = useRef<HTMLDivElement | null>(null);
  const autoplayed = useRef(false);

  const events = useMemo(() => data?.events ?? [], [data]);
  const replay = useReplay(events);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getIncident(id);
      setData(res);
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load incident');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAnalysis = useCallback(
    async (force = false) => {
      setAnalyzing(true);
      try {
        const res = await api.analyze(id, force);
        setAnalysis(res.analysis);
        setDegraded({ on: Boolean(res.degraded), reason: res.degradedReason });
        toast.push(
          res.degraded ? 'info' : 'success',
          res.degraded
            ? 'Analysis complete using the deterministic correlation engine.'
            : `Root cause identified with ${res.analysis.confidence}% confidence.`
        );
      } catch (err) {
        toast.push('error', err instanceof ApiError ? err.message : 'Analysis failed');
      } finally {
        setAnalyzing(false);
      }
    },
    [id, toast]
  );

  // Autoplay path from the landing page CTA.
  useEffect(() => {
    if (autoplayed.current || loading || events.length === 0) return;
    if (params.get('autoplay') === '1') {
      autoplayed.current = true;
      replay.play();
      if (!analysis) void runAnalysis(false);
    }
  }, [loading, events.length, params, replay, analysis, runAnalysis]);

  // Keyboard shortcuts for a stressful-incident-friendly UX.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        replay.playing ? replay.pause() : replay.play();
      }
      if (e.key === 'r' || e.key === 'R') replay.restart();
      if (e.key === 'e' || e.key === 'E') {
        evidenceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replay]);

  const jumpToEvent = useCallback(
    (eventId: string) => {
      setActiveEventId(eventId);
      replay.seekTo(eventId);
      window.setTimeout(() => {
        document.getElementById(`event-${eventId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
    },
    [replay]
  );

  const highlightedIds = useMemo(
    () => new Set((analysis?.evidence ?? []).map((e) => e.eventId)),
    [analysis]
  );

  if (loading) {
    return (
      <main className="container" style={{ padding: '32px 24px 72px' }}>
        <div className="col" style={{ gap: 16 }}>
          <SkeletonBlock height={28} width="45%" />
          <SkeletonBlock height={140} />
          <SkeletonBlock height={320} />
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="container" style={{ padding: '32px 24px 72px' }}>
        <ErrorState message={error ?? 'Incident not found'} onRetry={() => void load()} />
        <div style={{ marginTop: 16 }}>
          <Link to="/incidents" className="btn btn-sm">
            ← Back to incidents
          </Link>
        </div>
      </main>
    );
  }

  const { incident, services, whatChanged } = data;
  const durationLabel = duration(incident.startedAt, incident.resolvedAt);

  return (
    <main className="container" style={{ padding: '24px 24px 72px' }}>
      <Link to="/incidents" className="dim" style={{ fontSize: 13 }}>
        ← All incidents
      </Link>

      {/* Header */}
      <header
        className="panel"
        style={{
          marginTop: 12,
          marginBottom: 20,
          padding: 22,
          borderLeft: `3px solid ${
            incident.severity === 'critical'
              ? '#ef4444'
              : incident.severity === 'high'
                ? '#f59e0b'
                : '#38bdf8'
          }`,
        }}
      >
        <div className="row wrap" style={{ justifyContent: 'space-between', gap: 16 }}>
          <div className="col" style={{ gap: 8, minWidth: 0 }}>
            <div className="row wrap" style={{ gap: 10 }}>
              <span className="mono dim" style={{ fontSize: 11.5, letterSpacing: '0.1em' }}>
                INCIDENT · {incident.id.slice(0, 8).toUpperCase()}
              </span>
              <span className={`badge badge-${incident.severity}`}>{incident.severity}</span>
              <span className="badge badge-info">{incident.status}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.01em' }}>
              {incident.title}
            </h1>
            <div className="row wrap mono dim" style={{ gap: 10, fontSize: 12.5 }}>
              <span>{shortDate(incident.startedAt)}</span>
              <span>
                {clockTime(incident.startedAt)} →{' '}
                {incident.resolvedAt ? clockTime(incident.resolvedAt) : 'ongoing'}
              </span>
              <span aria-hidden>·</span>
              <span>{durationLabel}</span>
              <span aria-hidden>·</span>
              <span>{services[incident.serviceId]}</span>
              <span aria-hidden>·</span>
              <span>{events.length} events</span>
            </div>
          </div>
        </div>
      </header>

      {/* Root cause */}
      <div style={{ marginBottom: 20 }}>
        <RootCausePanel
          analysis={analysis}
          loading={analyzing}
          degraded={degraded.on}
          degradedReason={degraded.reason}
          onAnalyze={() => void runAnalysis(Boolean(analysis))}
          onJumpToEvent={jumpToEvent}
          onShowEvidence={() =>
            evidenceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        />
      </div>

      {/* Timeline + side panels */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.35fr) minmax(300px, 1fr)',
          gap: 20,
          alignItems: 'start',
        }}
        className="replay-grid"
      >
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Incident replay</h2>
            <span className="dim" style={{ fontSize: 11.5 }}>
              space · play/pause &nbsp; r · restart
            </span>
          </div>
          <div className="panel-body col" style={{ gap: 18 }}>
            <ReplayControls
              playing={replay.playing}
              speed={replay.speed}
              index={replay.index}
              total={replay.total}
              onPlay={replay.play}
              onPause={replay.pause}
              onRestart={replay.restart}
              onRevealAll={replay.revealAll}
              onSpeed={replay.setSpeed}
            />

            <div style={{ maxHeight: 620, overflowY: 'auto', paddingRight: 4 }}>
              <Timeline
                events={events}
                services={services}
                baseIso={incident.startedAt}
                revealedIndex={replay.index}
                activeEventId={activeEventId ?? replay.currentEvent?.id ?? null}
                highlightedIds={highlightedIds}
                onSelect={(eid) => setActiveEventId(eid)}
              />
            </div>
          </div>
        </section>

        <div className="col" style={{ gap: 20 }}>
          <WhatChanged data={whatChanged} services={services} />
          <BlastRadius data={incident.blastRadius} durationLabel={durationLabel} />
        </div>
      </div>

      {/* Evidence graph */}
      <section ref={evidenceRef} className="panel" style={{ marginTop: 20 }}>
        <div className="panel-header">
          <h2 className="panel-title">Evidence · causality graph</h2>
          <span className="dim" style={{ fontSize: 11.5 }}>
            correlation is not causation — edges are labelled by confidence
          </span>
        </div>
        <div className="panel-body">
          {analysis ? (
            <CausalityGraph
              events={events}
              causalChain={analysis.causalChain}
              services={services}
              onSelect={jumpToEvent}
              activeEventId={activeEventId}
            />
          ) : (
            <EmptyState
              title="No causality graph yet"
              description="Run the root cause analysis to correlate these events into a causal chain."
              action={
                <button className="btn btn-primary btn-sm" onClick={() => void runAnalysis(false)}>
                  Run analysis
                </button>
              }
            />
          )}
        </div>
      </section>

      {/* Remediation */}
      {analysis && analysis.recommendedActions.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <Remediation
            actions={analysis.recommendedActions}
            reason={`This plan is derived from the leading hypothesis at ${analysis.confidence}% confidence. Review the evidence above before acting.`}
          />
        </div>
      )}

      <style>{`
        @media (max-width: 1040px) {
          .replay-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </main>
  );
}