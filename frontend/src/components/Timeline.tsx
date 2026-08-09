import { forwardRef, useEffect, useRef } from 'react';
import type { IncidentEvent } from '../types';
import { clockTime, relativeOffset } from '../utils/format';
import { metaOf, humanType, severityColor } from '../utils/eventTypes';

interface Props {
  events: IncidentEvent[];
  services: Record<string, string>;
  baseIso: string;
  /** Index up to which events are revealed. -1 reveals everything. */
  revealedIndex: number;
  activeEventId: string | null;
  highlightedIds: Set<string>;
  onSelect: (eventId: string) => void;
}

export const Timeline = forwardRef<HTMLDivElement, Props>(function Timeline(
  { events, services, baseIso, revealedIndex, activeEventId, highlightedIds, onSelect },
  ref
) {
  const activeRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeEventId]);

  const visible = revealedIndex < 0 ? events : events.slice(0, revealedIndex + 1);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, position: 'relative' }}>
        {visible.map((e, i) => {
          const meta = metaOf(e.type);
          const isActive = e.id === activeEventId;
          const isHighlighted = highlightedIds.has(e.id);
          const isLast = i === visible.length - 1;

          return (
            <li
              key={e.id}
              ref={isActive ? activeRef : null}
              id={`event-${e.id}`}
              className="fade-up"
              style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
            >
              <button
                onClick={() => onSelect(e.id)}
                aria-current={isActive ? 'step' : undefined}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '78px 24px 1fr',
                  gap: 12,
                  width: '100%',
                  textAlign: 'left',
                  background: isActive
                    ? 'rgba(108,99,255,0.10)'
                    : isHighlighted
                      ? 'rgba(245,158,11,0.07)'
                      : 'transparent',
                  border: '1px solid',
                  borderColor: isActive
                    ? 'rgba(108,99,255,0.45)'
                    : isHighlighted
                      ? 'rgba(245,158,11,0.3)'
                      : 'transparent',
                  borderRadius: 10,
                  padding: '10px 12px',
                  color: 'inherit',
                  transition: 'all 0.18s var(--ease)',
                }}
              >
                <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                  <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                    {clockTime(e.timestamp)}
                  </span>
                  <span className="mono dim" style={{ fontSize: 11 }}>
                    {relativeOffset(e.timestamp, baseIso)}
                  </span>
                </div>

                <div style={{ position: 'relative', display: 'grid', justifyItems: 'center' }}>
                  <span
                    aria-hidden
                    style={{
                      width: 12,
                      height: 12,
                      marginTop: 5,
                      borderRadius: 3,
                      background: meta.color,
                      boxShadow: isActive ? `0 0 0 4px ${meta.color}33` : 'none',
                      transition: 'box-shadow 0.2s var(--ease)',
                      zIndex: 1,
                    }}
                  />
                  {!isLast && (
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute',
                        top: 19,
                        bottom: -12,
                        width: 1,
                        background: 'var(--border-strong)',
                      }}
                    />
                  )}
                </div>

                <div className="col" style={{ gap: 4, minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{humanType(e.type)}</span>
                    <span
                      className="badge"
                      style={{
                        background: `${severityColor(e.severity)}1f`,
                        color: severityColor(e.severity),
                        borderColor: `${severityColor(e.severity)}44`,
                      }}
                    >
                      {e.severity}
                    </span>
                    <span className="mono dim" style={{ fontSize: 11 }}>
                      {services[e.serviceId] ?? 'unknown'}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.45 }}>
                    {e.message}
                  </div>
                  <div className="mono dim" style={{ fontSize: 11 }}>
                    source: {e.source}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {visible.length === 0 && (
        <div className="muted" style={{ padding: 24, textAlign: 'center', fontSize: 14 }}>
          Press play to begin the replay.
        </div>
      )}
    </div>
  );
});