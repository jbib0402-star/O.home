import { useEffect, useId, useRef, useState } from 'react';
import { BGM_PLAYING, RECORDS_PLAYING } from '@/lib/youtube';
import { BeatEditor } from './BeatEditor';
import { RecordProgress } from './RecordProgress';
import { RecordPulse } from './RecordPulse';
import { RecordCover } from './RecordCover';
import type { RecordBeat, RecordEntry } from './recordEntry';
import styles from './records.module.css';

type Playback = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'blocked' | 'error';
type YouTubePlayer = InstanceType<NonNullable<Window['YT']>['Player']>;

export function RecordDeck({ entry, folder, request, restart, hasPrevious, hasNext, onPlay, onPrevious, onNext, onEnded, repeatOne = false, onToggleRepeat, onSaveBeat }: {
  entry?: RecordEntry; folder?: string; request: number; restart: boolean; hasPrevious: boolean; hasNext: boolean;
  onPlay: () => void; onPrevious: () => void; onNext: () => void; onEnded: () => void; onSaveBeat?: (beat?: RecordBeat) => void;
  repeatOne?: boolean; onToggleRepeat?: () => void;
}) {
  const videoId = entry?.youtubeId;
  const [beatEditorFor, setBeatEditorFor] = useState<string>();
  const beatKey = entry ? entry.id + ':' + videoId : undefined;
  const editingBeat = !!beatKey && beatEditorFor === beatKey;
  const videoPanelId = useId();
  const [videoOpen, setVideoOpen] = useState(false);
  const [activated, setActivated] = useState(request > 0);
  const [clockVersion, setClockVersion] = useState(0);
  const [playback, setPlayback] = useState<Playback>(request > 0 ? 'loading' : 'idle');
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const ready = useRef(false);
  const loadedVideo = useRef<string | undefined>(undefined);
  const desired = useRef({ videoId, play: request > 0 });
  const previousRequest = useRef({ videoId, request });
  const ended = useRef(onEnded);
  const started = useRef(onPlay);
  ended.current = onEnded;
  started.current = onPlay;

  const play = () => {
    onPlay();
    desired.current.play = true;
    setActivated(true);
    if (!ready.current) setPlayback('loading');
    else player.current?.playVideo();
  };

  useEffect(() => {
    const before = previousRequest.current;
    previousRequest.current = { videoId, request };
    if (!videoId) return;
    const requested = request > 0 && before.request !== request;
    const changed = before.videoId !== videoId;
    if (!requested && !changed) return;

    desired.current = { videoId, play: requested };
    if (requested) {
      setActivated(true);
      if (changed || restart || !ready.current) setPlayback('loading');
    }
    if (!ready.current) return;
    if (changed || (requested && restart)) {
      setClockVersion(value => value + 1);
      loadedVideo.current = videoId;
      if (requested) player.current?.loadVideoById(videoId);
      else {
        setPlayback('idle');
        player.current?.cueVideoById(videoId);
      }
    } else if (requested) {
      player.current?.playVideo();
    }
  }, [videoId, request, restart]);

  useEffect(() => {
    const pause = () => {
      desired.current.play = false;
      if (ready.current) player.current?.pauseVideo();
    };
    window.addEventListener(BGM_PLAYING, pause);
    return () => window.removeEventListener(BGM_PLAYING, pause);
  }, []);

  useEffect(() => {
    if (!activated || !holder.current) return;
    const container = holder.current;
    const mount = document.createElement('div');
    container.replaceChildren(mount);
    let cancelled = false;
    const fail = () => { if (!cancelled) setPlayback('error'); };
    const timeout = window.setTimeout(fail, 15000);
    const init = () => {
      const initialVideoId = desired.current.videoId;
      if (cancelled || player.current || !window.YT?.Player || !initialVideoId) return;
      loadedVideo.current = initialVideoId;
      player.current = new window.YT.Player(mount, {
        videoId: initialVideoId,
        playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => {
            if (cancelled) return;
            window.clearTimeout(timeout);
            ready.current = true;
            const next = desired.current;
            if (next.videoId && next.videoId !== loadedVideo.current) {
              loadedVideo.current = next.videoId;
              if (next.play) player.current?.loadVideoById(next.videoId);
              else player.current?.cueVideoById(next.videoId);
            } else if (next.play) {
              player.current?.playVideo();
            }
            if (!next.play) setPlayback('idle');
          },
          onStateChange: ({ data }: { data: number }) => {
            if (cancelled) return;
            switch (data) {
              case 0:
                setPlayback('ended');
                if (desired.current.play) {
                  desired.current.play = false;
                  ended.current();
                }
                break;
              case 1:
                desired.current.play = true;
                started.current();
                setPlayback('playing');
                window.dispatchEvent(new Event(RECORDS_PLAYING));
                break;
              case 2: setPlayback('paused'); break;
              case 3: setPlayback('loading'); break;
              case 5: setPlayback('idle'); break;
            }
          },
          onAutoplayBlocked: () => { if (!cancelled) setPlayback('blocked'); },
          onError: ({ data }: { data: number }) => {
            window.clearTimeout(timeout);
            fail();
            // 제한되거나 삭제된 영상은 폴더에서 건너뛴다.
            if (!cancelled && desired.current.play && [2, 5, 100, 101, 150].includes(data)) {
              desired.current.play = false;
              ended.current();
            }
          },
        },
      });
    };

    const prior = window.onYouTubeIframeAPIReady;
    const onApiReady = () => { prior?.(); init(); };
    let script: HTMLScriptElement | null = null;
    if (window.YT?.Player) init();
    else {
      window.onYouTubeIframeAPIReady = onApiReady;
      script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!script) {
        script = document.createElement('script');
        script.id = 'yt-iframe-api';
        script.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(script);
      }
      script.addEventListener('error', fail);
    }
    return () => {
      cancelled = true;
      ready.current = false;
      window.clearTimeout(timeout);
      script?.removeEventListener('error', fail);
      if (window.onYouTubeIframeAPIReady === onApiReady) window.onYouTubeIframeAPIReady = prior;
      player.current?.destroy();
      player.current = null;
      container.replaceChildren();
    };
  }, [activated]);

  const playing = playback === 'playing';
  const pause = () => {
    desired.current.play = false;
    if (ready.current) player.current?.pauseVideo();
    else setPlayback('paused');
  };
  const status = {
    idle: '재생 대기', loading: '불러오는 중', playing: '재생 중', paused: '일시정지',
    ended: '재생 완료', blocked: '재생 대기', error: '재생 불가',
  }[playback];

  return (
    <section className={styles.deck} aria-label="턴테이블">
      <div className={styles.turntable} data-playing={playing} aria-hidden="true">
        <RecordPulse playing={playing} beat={entry?.beat} trackId={entry?.id} player={player} />
        <div className={styles.platter}>
          <div className={styles.vinyl}>
            <div className={styles.label}><RecordCover key={entry?.imgId ?? videoId} videoId={videoId} imgId={entry?.imgId} /></div>
          </div>
        </div>
        <span className={styles.tonearm} />
        <span className={styles.deckLight} />
      </div>
      <div className={styles.track}>
        {entry ? <>
          <p className={styles.status} role="status"><span />{status}</p>
          <h2>{entry.title}</h2>
          {entry.artist && <p className={styles.artist}>{entry.artist}</p>}
          {folder && <p className={styles.playbackFolder}>{folder}</p>}
          {entry.note && <p className={styles.note}>{entry.note}</p>}
          <div className={styles.controls}>
            <button type="button" aria-label="이전 곡" disabled={!hasPrevious} onClick={onPrevious}>◂◂</button>
            <button type="button" className={styles.primary} aria-label={playing ? '일시정지' : '재생'}
              disabled={playback === 'error' || playback === 'loading'}
              onClick={playing ? pause : play}>
              <span className={playing ? styles.pauseIcon : styles.playIcon} aria-hidden="true" />
            </button>
            <button type="button" aria-label="다음 곡" disabled={!hasNext} onClick={onNext}>▸▸</button>
          </div>
          <RecordProgress key={videoId + ':' + clockVersion} player={player}
            active={playing || playback === 'paused' || playback === 'ended'} ended={playback === 'ended'} />
          {onToggleRepeat && <button type="button" className={styles.beatToggle} aria-pressed={repeatOne}
            onClick={onToggleRepeat}>↻ 한 곡 반복 {repeatOne ? '켜짐' : '꺼짐'}</button>}
          {onSaveBeat && <button type="button" className={styles.beatToggle} aria-expanded={editingBeat}
            onClick={() => setBeatEditorFor(editingBeat ? undefined : beatKey)}>박자 맞추기</button>}
          {editingBeat && onSaveBeat && <BeatEditor key={beatKey} playing={playing} saved={entry.beat}
            readTime={() => player.current?.getCurrentTime()} onSave={onSaveBeat}
            onClose={() => setBeatEditorFor(undefined)} />}
          {playback === 'blocked' && <p className={styles.playerHint}>재생 버튼을 한 번 더 눌러 주세요.</p>}
          {playback === 'error' && <p className={styles.playerHint}>이 페이지에서 영상을 재생할 수 없어요.</p>}
        </> : <div className={styles.emptyDeck}>
          <h2>턴테이블</h2>
          <p>모아둔 곡을 고르면 여기서 재생돼요.</p>
        </div>}
      </div>
      {entry && (
        <div className={styles.video}>
          <button type="button" className={styles.videoToggle} aria-expanded={videoOpen} aria-controls={videoPanelId}
            onClick={() => setVideoOpen(open => !open)}>
            YouTube 영상 {videoOpen ? '접기' : '펼치기'} <span aria-hidden="true">{videoOpen ? '▴' : '▾'}</span>
          </button>
          <div id={videoPanelId} className={styles.videoPanel} hidden={!videoOpen}>
            <div ref={holder} className={styles.videoFrame} hidden={!activated} />
            {!activated && videoOpen && <button type="button" className={styles.videoPreview} aria-label="유튜브 영상 재생" onClick={play}>
              <RecordCover videoId={videoId} /><span aria-hidden="true" />
            </button>}
            <a href={'https://www.youtube.com/watch?v=' + entry.youtubeId} target="_blank" rel="noreferrer">YouTube에서 듣기 ↗</a>
          </div>
        </div>
      )}
    </section>
  );
}
