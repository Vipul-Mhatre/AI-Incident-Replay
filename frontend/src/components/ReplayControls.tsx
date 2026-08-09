import type { Speed } from '../hooks/useReplay';

interface Props {
  playing: boolean;
  speed: Speed;
  index: number;
  total: number;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onRevealAll: () => void;
  onSpeed: (s: Speed) => void;
}

const SPEEDS: Speed[] = [0.5, 1, 2];

export function ReplayControls({
  playing,
  speed,
  index,
  total,
  onPlay,
  onPause,
  onRestart,
  onRevealAll,
  onSpeed,
}: Props) {
  const progress = total === 0 ? 0 : Math.max(0, Math.min(((index + 1) / total) * 100, 100));

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <button
          className="btn btn-primary btn-sm"
          onClick={playing ? onPause : onPlay}
          disabled={total === 0}
          aria-label={playing ? 'Pause replay' : 'Play replay'}
        >
          <span aria-hidden>{playing ? '❚❚' : '▶'}</span>
          {playing ? 'Pause' : index >= total - 1 && total > 0 ? 'Replay' : 'Replay Incident'}
        </button>

        <button className="btn btn-sm" onClick={onRestart} disabled={total === 0}>
          ↻ Restart
        </button>

        <button className="btn btn-sm" onClick={onRevealAll} disabled={total === 0 || index >= total - 1}>
          Skip to end
        </button>

        <div
          className="row"
          role="group"
          aria-label="Playback speed"
          style={{
            gap: 2,
            marginLeft: 'auto',
            background: 'var(--bg-alt)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: 2,
          }}
        >
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => onSpeed(s)}
              aria-pressed={speed === s}
              className="mono"
              style={{
                border: 'none',
                background: speed === s ? 'var(--primary)' : 'transparent',
                color: speed === s ? '#fff' : 'var(--text-2)',
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.max(index + 1, 0)}
        style={{ height: 3, background: 'var(--border)', borderRadius: 999, overflow: 'hidden' }}
      >
        <div
          style={{
            height: '100%',
            width: `${progress}%`,
            background: 'linear-gradient(90deg, var(--primary), #a78bfa)',
            transition: 'width 0.35s var(--ease)',
          }}
        />
      </div>

      <div className="mono dim" style={{ fontSize: 11 }}>
        {total === 0 ? 'No events' : `Event ${Math.max(index + 1, 0)} of ${total}`}
      </div>
    </div>
  );
}