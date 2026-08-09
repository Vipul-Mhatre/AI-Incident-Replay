import type { WhatChanged as WhatChangedData } from '../types';
import { clockTime } from '../utils/format';

interface Props {
  data: WhatChangedData;
  services: Record<string, string>;
}

const CATEGORY_LABEL: Record<string, string> = {
  deployment: 'Deployment',
  environment_variable: 'Environment variable',
  database_configuration: 'Database configuration',
  infrastructure: 'Infrastructure',
};

const CATEGORY_COLOR: Record<string, string> = {
  deployment: '#6c63ff',
  environment_variable: '#f59e0b',
  database_configuration: '#38bdf8',
  infrastructure: '#a78bfa',
};

function Counter({ label, value }: { label: string; value: number }) {
  const active = value > 0;
  return (
    <div
      className="col"
      style={{
        gap: 2,
        padding: '12px 14px',
        background: active ? 'rgba(108,99,255,0.07)' : 'var(--bg-alt)',
        border: '1px solid',
        borderColor: active ? 'rgba(108,99,255,0.25)' : 'var(--border)',
        borderRadius: 10,
      }}
    >
      <span className="mono" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>
        {value}
      </span>
      <span className="label" style={{ fontSize: 10 }}>
        {label}
      </span>
    </div>
  );
}

export function WhatChanged({ data, services }: Props) {
  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">What changed?</h2>
        <span className="dim" style={{ fontSize: 12 }}>
          before detection
        </span>
      </div>

      <div className="panel-body col" style={{ gap: 18 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
            gap: 10,
          }}
        >
          <Counter label="Deployments" value={data.deployments} />
          <Counter label="Env variables" value={data.environmentVariables} />
          <Counter label="DB config" value={data.databaseConfiguration} />
          <Counter label="Infrastructure" value={data.infrastructure} />
          <Counter label="Dependencies" value={data.dependencies} />
        </div>

        {data.items.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            No changes were recorded in the window preceding this incident. That itself is
            evidence — it points away from a change-induced cause.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {data.items.map((item, i) => {
              const color = CATEGORY_COLOR[item.category] ?? '#64748b';
              const imminent = item.secondsBeforeIncident > 0 && item.secondsBeforeIncident < 120;

              return (
                <li
                  key={i}
                  className="row"
                  style={{
                    gap: 12,
                    padding: '10px 12px',
                    background: imminent ? 'rgba(245,158,11,0.06)' : 'var(--bg-alt)',
                    border: '1px solid',
                    borderColor: imminent ? 'rgba(245,158,11,0.28)' : 'var(--border)',
                    borderLeft: `3px solid ${color}`,
                    borderRadius: 8,
                  }}
                >
                  <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
                    <span className="row wrap" style={{ gap: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {CATEGORY_LABEL[item.category] ?? item.category}
                      </span>
                      <span className="mono muted" style={{ fontSize: 12.5 }}>
                        {item.label}
                      </span>
                    </span>
                    <span className="mono dim" style={{ fontSize: 11 }}>
                      {services[item.serviceId] ?? 'unknown'} · {clockTime(item.timestamp)}
                    </span>
                  </div>

                  <span
                    className="mono"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: imminent ? '#fcd34d' : 'var(--text-3)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.secondsBeforeIncident >= 0
                      ? `${item.secondsBeforeIncident}s before`
                      : `${Math.abs(item.secondsBeforeIncident)}s after`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}