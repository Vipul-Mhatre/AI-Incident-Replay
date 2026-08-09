import { useCallback, useEffect, useRef, useState } from 'react';
import type { IncidentEvent } from '../types';

export type Speed = 0.5 | 1 | 2;

/**
 * Drives the chronological replay. Real event spacing is compressed into a
 * fixed per-step cadence so a 9-minute incident replays in about 20 seconds,
 * while preserving relative ordering and pacing between clustered events.
 */
export function useReplay(events: IncidentEvent[]) {
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const timer = useRef<number | null>(null);

  const total = events.length;
  const finished = index >= total - 1;

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => {
    if (!playing || total === 0) {
      clear();
      return;
    }

    if (index >= total - 1) {
      setPlaying(false);
      return;
    }

    const current = events[Math.max(index, 0)];
    const next = events[index + 1];
    const gapMs = next && current
      ? new Date(next.timestamp).getTime() - new Date(current.timestamp).getTime()
      : 0;

    // Compress real time: 1s floor, 2.2s ceiling, scaled by playback speed.
    const scaled = Math.min(Math.max(gapMs / 30, 600), 2200) / speed;
    const delay = index < 0 ? 350 / speed : scaled;

    timer.current = window.setTimeout(() => setIndex((i) => i + 1), delay);
    return clear;
  }, [playing, index, total, speed, events, clear]);

  useEffect(() => clear, [clear]);

  const play = useCallback(() => {
    if (total === 0) return;
    setIndex((i) => (i >= total - 1 ? -1 : i));
    setPlaying(true);
  }, [total]);

  const pause = useCallback(() => setPlaying(false), []);

  const restart = useCallback(() => {
    clear();
    setIndex(-1);
    setPlaying(true);
  }, [clear]);

  const revealAll = useCallback(() => {
    clear();
    setPlaying(false);
    setIndex(total - 1);
  }, [clear, total]);

  const seekTo = useCallback(
    (eventId: string) => {
      const i = events.findIndex((e) => e.id === eventId);
      if (i >= 0) {
        clear();
        setPlaying(false);
        setIndex((prev) => Math.max(prev, i));
      }
    },
    [events, clear]
  );

  return {
    index,
    playing,
    speed,
    finished,
    total,
    setSpeed,
    play,
    pause,
    restart,
    revealAll,
    seekTo,
    currentEvent: index >= 0 ? events[index] : null,
  };
}