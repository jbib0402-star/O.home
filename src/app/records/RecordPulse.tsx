import { useEffect, useRef, type RefObject } from 'react';
import type { RecordBeat } from './recordEntry';
import styles from './records.module.css';

type PlaybackClock = {
  getCurrentTime: () => number;
  getPlaybackRate?: () => number;
};

export function RecordPulse({ playing, beat, trackId, player }: {
  playing: boolean;
  beat?: RecordBeat;
  trackId?: string;
  player: RefObject<PlaybackClock | null>;
}) {
  const ring = useRef<HTMLSpanElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const bpm = beat?.bpm;
  const offset = beat?.offset ?? 0;
  useEffect(() => {
    const edge = ring.current;
    const light = indicator.current;
    if (!playing || !edge || !light || !edge.animate) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animations: Animation[] = [];
    let timer: number | undefined;
    const synced = bpm !== undefined && Number.isFinite(bpm) && bpm >= 40 && bpm <= 230 && Number.isFinite(offset);
    const duration = synced ? 60000 / bpm : 2400;
    const stop = () => {
      animations.forEach(animation => animation.cancel());
      animations = [];
      if (timer !== undefined) window.clearInterval(timer);
    };
    const start = () => {
      stop();
      if (motion.matches) return;
      const timing = { duration, iterations: Infinity };
      animations = [
        light.animate([
          { transform: 'scale(1.1)', opacity: .84, offset: 0 },
          { transform: 'scale(1.55)', opacity: .37, offset: .22 },
          { transform: 'scale(1.1)', opacity: 0, offset: .55 },
          { transform: 'scale(1.1)', opacity: 0, offset: 1 },
        ], timing),
        edge.animate([
          { clipPath: 'inset(65% -16px -16px 76%)', opacity: 0, offset: 0 },
          { clipPath: 'inset(35% -16px -16px 38%)', opacity: .7, offset: .16 },
          { clipPath: 'inset(-16px)', opacity: .36, offset: .49 },
          { clipPath: 'inset(-16px)', opacity: 0, offset: 1 },
        ], timing),
      ];
      if (!synced) return;
      const resync = () => {
        if (!animations.length || !player.current) return;
        const time = player.current.getCurrentTime();
        const rate = player.current.getPlaybackRate?.() ?? 1;
        if (!Number.isFinite(time) || !Number.isFinite(rate) || rate <= 0) return;
        const phase = (((time - offset) * 1000 % duration) + duration) % duration;
        const shown = Number(animations[0].currentTime ?? 0) % duration;
        const drift = Math.abs(shown - phase);
        animations.forEach(animation => {
          if (animation.playbackRate !== rate) animation.updatePlaybackRate(rate);
          if (Math.min(drift, duration - drift) > 72) animation.currentTime = phase;
        });
      };
      resync();
      timer = window.setInterval(resync, 250);
    };
    start();
    motion.addEventListener('change', start);
    return () => { stop(); motion.removeEventListener('change', start); };
  }, [bpm, offset, player, playing, trackId]);

  return <>
    <span className={styles.pulseRing} ref={ring} aria-hidden="true" />
    <span className={styles.pulseIndicator} ref={indicator} aria-hidden="true" />
  </>;
}
