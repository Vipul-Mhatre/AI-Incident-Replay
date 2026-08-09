import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../utils/api';
import type { Scenario } from '../types';
import { useToast } from './Toast';

const STEP_LABELS = [
  'Deployment event',
  'Configuration change',
  'Database anomaly',
  'API errors',
  'Incident detected',
];

export function SimulateIncident({ onCreated }: { onCreated?: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [running, setRunning] = useState(false);
  const [visibleSteps, setVisibleSteps] = useState(0);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    api
      .listScenarios()
      .then((r) => setScenarios(r.scenarios))
      .catch(() => setScenarios([]));

    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const run = async (key: string) => {
    setRunning(true);
    setVisibleSteps(0);
    setCreatedId(null);

    // Reveal progress steps while the request is in flight.
    STEP_LABELS.forEach((_, i) => {
      timers.current.push(
        window.setTimeout(() => setVisibleSteps(i + 1), 320 * (i + 1))
      );
    });

    try {
      const res = await api.simulate(key);
      setCreatedId(res.incidentId);
      setVisibleSteps(STEP_LABELS.length);
      toast.push('success', 'Incident generated and detected.');
      onCreated?.();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Simulation failed';
      toast.push('error', message);
      setVisibleSteps(0);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Simulate incident</h2>
        <span className="badge badge-primary">live demo</span>
      </div>

      <div className="panel-body col" style={{ gap: 16 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
          Generate a controlled failure. The new incident flows through the same correlation
          engine and analysis pipeline as any other — nothing is pre-computed.
        </p>

        <div className="row wrap" style={{ gap: 8 }}>
          {scenarios.length === 0 && !running && (
            <span className="dim" style={{ fontSize: 13 }}>
              Loading scenarios…
            </span>
          )}
          {scenarios.map((s) => (
            <button
              key={s.key}
              className="btn btn-sm"
              onClick={() => run(s.key)}
              disabled={running}
              title={s.description}
            >
              {running ? <span className="spinner" aria-hidden /> : '⚡'} {s.label}
            </button>
          ))}
        </div>

        {visibleSteps > 0 && (
          <div className="col" style={{ gap: 6 }}>
            {STEP_LABELS.slice(0, visibleSteps).map((label) => (
              <span
                key={label}
                className="row fade-up mono"
                style={{ gap: 8, fontSize: 12.5, color: 'var(--success)' }}
              >
                <span aria-hidden>✓</span>
                <span className="muted">{label}</span>
              </span>
            ))}
          </div>
        )}

        {createdId && (
          <button
            className="btn btn-primary fade-up"
            onClick={() => navigate(`/incidents/${createdId}?autoplay=1`)}
          >
            ▶ Replay incident
          </button>
        )}
      </div>
    </section>
  );
}