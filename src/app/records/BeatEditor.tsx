import { useState } from 'react';
import type { RecordBeat } from './recordEntry';
import styles from './records.module.css';

function measure(taps: number[]): RecordBeat | undefined {
  if (taps.length < 4) return undefined;
  const gaps = taps.slice(1).map((time, index) => time - taps[index]).sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const interval = gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2;
  return { bpm: Math.round(6000 / interval) / 100, offset: taps[taps.length - 1] };
}

export function BeatEditor({ playing, saved, readTime, onSave, onClose }: {
  playing: boolean; saved?: RecordBeat;
  readTime: () => number | undefined;
  onSave: (beat?: RecordBeat) => void;
  onClose: () => void;
}) {
  const [taps, setTaps] = useState<number[]>([]);
  const beat = measure(taps);

  const tap = () => {
    const time = readTime();
    if (time === undefined || !Number.isFinite(time)) return;
    setTaps(previous => {
      const last = previous.at(-1);
      if (last === undefined) return [time];
      const gap = time - last;
      if (gap < 0 || gap > 60 / 40) return [time];
      if (gap < 60 / 230) return previous;
      return [...previous.slice(-6), time];
    });
  };

  return (
    <div className={styles.beatEditor}>
      <div className={styles.beatActions}>
        <button type="button" disabled={!playing} onClick={tap}>박자에 맞춰 탭</button>
        <span role="status">{!playing ? '곡을 재생해 주세요' : beat ? Math.round(beat.bpm) + ' BPM' : taps.length + ' / 4'}</span>
      </div>
      <div className={styles.beatActions}>
        <button type="button" disabled={!beat} onClick={() => { onSave(beat); onClose(); }}>박자 저장</button>
        {saved && <button type="button" onClick={() => { onSave(); onClose(); }}>박자 지우기</button>}
      </div>
    </div>
  );
}
