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
  const bpm = beat?.bpm;
  const offset = beat?.offset ?? 0;
  useEffect(() => {
    const element = ring.current;
    if (!playing || !element || !element.animate) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation: Animation | undefined;
    let timer: number | undefined;
    const synced = bpm !== undefined && Number.isFinite(bpm) && bpm >= 40 && bpm <= 230 && Number.isFinite(offset);
    const duration = synced ? 60000 / bpm : 2400;
    const stop = () => {
      animation?.cancel();
      animation = undefined;
      if (timer !== undefined) window.clearInterval(timer);
    };
    const start = () => {
      stop();
      if (motion.matches) return;
      animation = element.animate([
        { transform: 'scale(.99)', opacity: .68, offset: 0 },
        { transform: 'scale(1.035)', opacity: .23, offset: .34 },
        { transform: 'scale(1.09)', opacity: 0, offset: 1 },
      ], { duration, iterations: Infinity, easing: 'ease-out' });
      if (!synced) return;
      const resync = () => {
        if (!animation || !player.current) return;
        const time = player.current.getCurrentTime();
        const rate = player.current.getPlaybackRate?.() ?? 1;
        if (!Number.isFinite(time) || !Number.isFinite(rate) || rate <= 0) return;
        const phase = (((time - offset) * 1000 % duration) + duration) % duration;
        const shown = Number(animation.currentTime ?? 0) % duration;
        const drift = Math.abs(shown - phase);
        if (animation.playbackRate !== rate) animation.updatePlaybackRate(rate);
        if (Math.min(drift, duration - drift) > 72) animation.currentTime = phase;
      };
      resync();
      timer = window.setInterval(resync, 250);
    };
    start();
    motion.addEventListener('change', start);
    return () => { stop(); motion.removeEventListener('change', start); };
  }, [bpm, offset, player, playing, trackId]);

  return <span className={styles.pulseRing} ref={ring} aria-hidden="true" />;
}
