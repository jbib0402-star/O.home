import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import styles from './records.module.css';

type PlayerClock = {
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
};

function formatTime(seconds: number) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  return minutes + ':' + String(total % 60).padStart(2, '0');
}

export function RecordProgress({ player, active, ended }: {
  player: RefObject<PlayerClock | null>;
  active: boolean;
  ended: boolean;
}) {
  const [clock, setClock] = useState({ time: 0, duration: 0 });
  const [preview, setPreview] = useState<number>();
  const dragging = useRef(false);
  const pending = useRef<{ time: number; until: number } | null>(null);
  const duration = clock.duration;

  useEffect(() => {
    if (!active) {
      dragging.current = false;
      pending.current = null;
      setPreview(undefined);
      return;
    }

    const read = () => {
      const length = player.current?.getDuration() ?? 0;
      if (!Number.isFinite(length) || length <= 0) return;
      const position = player.current?.getCurrentTime() ?? 0;
      const current = Number.isFinite(position) ? Math.max(0, Math.min(position, length)) : 0;
      if (pending.current && (Math.abs(current - pending.current.time) < 1 || performance.now() >= pending.current.until)) {
        pending.current = null;
      }
      const time = pending.current?.time ?? (ended ? length : current);
      setClock(previous => previous.time === time && previous.duration === length ? previous : { time, duration: length });
    };
    read();
    const interval = window.setInterval(read, 250);
    return () => window.clearInterval(interval);
  }, [active, ended, player]);

  const seek = (value: number) => {
    if (!active || !player.current || !duration) return;
    const time = Math.max(0, Math.min(value, duration));
    pending.current = { time, until: performance.now() + 1000 };
    setClock({ time, duration });
    player.current.seekTo(time, true);
  };

  const ready = duration > 0;
  const shown = ready ? preview ?? clock.time : 0;
  return (
    <div className={styles.progress}>
      <input type="range" aria-label="재생 위치" aria-valuetext={formatTime(shown)}
        min={0} max={ready ? duration : 1} step="any" value={shown} disabled={!ready || !active}
        style={{ '--seek-fill': (ready ? shown / duration * 100 : 0) + '%' } as CSSProperties}
        onPointerDown={() => { dragging.current = true; }}
        onPointerCancel={() => { dragging.current = false; setPreview(undefined); }}
        onLostPointerCapture={() => { dragging.current = false; setPreview(undefined); }}
        onPointerUp={event => {
          if (!dragging.current) return;
          dragging.current = false;
          setPreview(undefined);
          seek(event.currentTarget.valueAsNumber);
        }}
        onKeyDown={event => {
          const durations: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 };
          if (event.key in durations || event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            seek(event.key === 'Home' ? 0 : event.key === 'End' ? duration : shown + durations[event.key]);
          }
        }}
        onChange={event => {
          if (dragging.current) setPreview(event.target.valueAsNumber);
          else seek(event.target.valueAsNumber);
        }} />
      <span>{formatTime(shown)} <span aria-hidden="true">/</span> {ready ? formatTime(duration) : '–:––'}</span>
    </div>
  );
}
