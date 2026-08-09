import { useMemo, useState } from 'react';
import type { CausalLink, IncidentEvent } from '../types';
import { clockTime } from '../utils/format';
import { metaOf, humanType, confidenceBand } from '../utils/eventTypes';

interface Props {
  events: IncidentEvent[];
  causalChain: CausalLink[];
  services: Record<string, string>;
  onSelect: (eventId: string) => void;
  activeEventId: string | null;
}

interface Node {
  event: IncidentEvent;
  depth: number;
  lane: number;
  inbound: CausalLink[];
}

const NODE_W = 210;
const NODE_H = 62;
const GAP_X = 64;
const GAP_Y = 22;

/**
 * Lays the causal chain out as a left-to-right DAG. Depth is the longest path
 * from any root, so branches (one cause -> two effects) render side by side.
 */
function layout(events: IncidentEvent[], chain: CausalLink[]): { nodes: Node[]; width: number; height: number } {
  const byId = new Map(events.map((e) => [e.id, e]));
  const involved = new Set<string>();
  for (const link of chain) {
    if (byId.has(link.fromEventId)) involved.add(link.fromEventId);
    if (byId.has(link.toEventId)) involved.add(link.toEventId);
  }

  const valid = chain.filter((l) => involved.has(l.fromEventId) && involved.has(l.toEventId));
  const depth = new Map<string, number>();
  for (const id of involved) depth.set(id, 0);

  // Relax longest-path depths. Chains here are short, so a bounded loop is fine.
  for (let pass = 0; pass < involved.size + 1; pass++) {
    let changed = false;
    for (const l of valid) {
      const next = (depth.get(l.fromEventId) ?? 0) + 1;
      if (next > (depth.get(l.toEventId) ?? 0)) {
        depth.set(l.toEventId, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const byDepth = new Map<number, string[]>();
  for (const id of involved) {
    const d = depth.get(id) ?? 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(id);
  }

  const nodes: Node[] = [];
  for (const [d, ids] of [...byDepth.entries()].sort((a, b) => a[0] - b[0])) {
    ids
      .sort((a, b) => {
        const ea = byId.get(a)!;
        const eb = byId.get(b)!;
        return new Date(ea.timestamp).getTime() - new Date(eb.timestamp).getTime();
      })
      .forEach((id, lane) => {
        nodes.push({
          event: byId.get(id)!,
          depth: d,
          lane,
          inbound: valid.filter((l) => l.toEventId === id),
        });
      });
  }

  const maxDepth = Math.max(0, ...nodes.map((n) => n.depth));
  const maxLane = Math.max(0, ...nodes.map((n) => n.lane));

  return {
    nodes,
    width: (maxDepth + 1) * NODE_W + maxDepth * GAP_X + 20,
    height: (maxLane + 1) * NODE_H + maxLane * GAP_Y + 20,
  };
}

function nodePos(n: Node): { x: number; y: number } {
  return { x: 10 + n.depth * (NODE_W + GAP_X), y: 10 + n.lane * (NODE_H + GAP_Y) };
}

export function CausalityGraph({ events, causalChain, services, onSelect, activeEventId }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { nodes, width, height } = useMemo(() => layout(events, causalChain), [events, causalChain]);

  if (nodes.length === 0) {
    return (
      <div className="muted" style={{ padding: 24, fontSize: 14, textAlign: 'center' }}>
        No causal chain has been established yet. Run the root cause analysis to build the graph.
      </div>
    );
  }

  const posById = new Map(nodes.map((n) => [n.event.id, nodePos(n)]));

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row wrap" style={{ gap: 14 }}>
        {[
          { label: 'Confirmed', color: '#22c55e' },
          { label: 'Strong correlation', color: '#f59e0b' },
          { label: 'Possible correlation', color: '#fb923c' },
          { label: 'Unrelated', color: '#64748b' },
        ].map((l) => (
          <span key={l.label} className="row" style={{ gap: 6, fontSize: 11.5 }}>
            <span
              aria-hidden
              style={{ width: 16, height: 2, background: l.color, borderRadius: 2 }}
            />
            <span className="muted">{l.label}</span>
          </span>
        ))}
      </div>

      <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
        <div style={{ position: 'relative', width, height, minWidth: '100%' }}>
          <svg
            width={width}
            height={height}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            aria-hidden
          >
            <defs>
              {['#22c55e', '#f59e0b', '#fb923c', '#64748b'].map((c) => (
                <marker
                  key={c}
                  id={`arrow-${c.replace('#', '')}`}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={c} />
                </marker>
              ))}
            </defs>

            {nodes.flatMap((n) =>
              n.inbound.map((link) => {
                const from = posById.get(link.fromEventId);
                const to = posById.get(link.toEventId);
                if (!from || !to) return null;

                const band = confidenceBand(link.confidence);
                const x1 = from.x + NODE_W;
                const y1 = from.y + NODE_H / 2;
                const x2 = to.x;
                const y2 = to.y + NODE_H / 2;
                const mid = (x1 + x2) / 2;

                const isActive =
                  hovered === link.fromEventId ||
                  hovered === link.toEventId ||
                  activeEventId === link.fromEventId ||
                  activeEventId === link.toEventId;

                return (
                  <g key={`${link.fromEventId}-${link.toEventId}`}>
                    <path
                      d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={band.color}
                      strokeWidth={isActive ? 2.4 : 1.5}
                      strokeOpacity={isActive ? 1 : 0.55}
                      markerEnd={`url(#arrow-${band.color.replace('#', '')})`}
                      strokeDasharray={link.relationship === 'contributing' ? '5 4' : undefined}
                      style={{ transition: 'all 0.18s var(--ease)' }}
                    />
                    {isActive && (
                      <text
                        x={mid}
                        y={(y1 + y2) / 2 - 7}
                        textAnchor="middle"
                        fill={band.color}
                        fontSize="10"
                        fontFamily="var(--mono)"
                        fontWeight="700"
                      >
                        {Math.round(link.confidence)}%
                      </text>
                    )}
                  </g>
                );
              })
            )}
          </svg>

          {nodes.map((n) => {
            const p = nodePos(n);
            const meta = metaOf(n.event.type);
            const isActive = n.event.id === activeEventId;

            return (
              <button
                key={n.event.id}
                onClick={() => onSelect(n.event.id)}
                onMouseEnter={() => setHovered(n.event.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(n.event.id)}
                onBlur={() => setHovered(null)}
                title={n.event.message}
                style={{
                  position: 'absolute',
                  left: p.x,
                  top: p.y,
                  width: NODE_W,
                  height: NODE_H,
                  textAlign: 'left',
                  background: isActive ? 'rgba(108,99,255,0.12)' : 'var(--panel-2)',
                  border: '1px solid',
                  borderColor: isActive ? 'rgba(108,99,255,0.55)' : 'var(--border-strong)',
                  borderLeft: `3px solid ${meta.color}`,
                  borderRadius: 8,
                  padding: '8px 10px',
                  color: 'inherit',
                  display: 'grid',
                  gap: 2,
                  alignContent: 'center',
                  transition: 'all 0.16s var(--ease)',
                }}
              >
                <span className="row" style={{ gap: 6, justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>{humanType(n.event.type)}</span>
                  <span className="mono dim" style={{ fontSize: 10 }}>
                    {clockTime(n.event.timestamp)}
                  </span>
                </span>
                <span
                  className="muted"
                  style={{
                    fontSize: 11.5,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {n.event.message}
                </span>
                <span className="mono dim" style={{ fontSize: 10 }}>
                  {services[n.event.serviceId] ?? 'unknown'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {hovered && (
        <div
          className="col"
          style={{
            gap: 4,
            padding: '10px 12px',
            background: 'var(--bg-alt)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            fontSize: 12.5,
          }}
        >
          {causalChain
            .filter((l) => l.toEventId === hovered || l.fromEventId === hovered)
            .slice(0, 3)
            .map((l, i) => (
              <span key={i} className="muted">
                <span style={{ color: confidenceBand(l.confidence).color, fontWeight: 600 }}>
                  {confidenceBand(l.confidence).label}:
                </span>{' '}
                {l.explanation}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}