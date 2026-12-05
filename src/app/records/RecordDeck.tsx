import { useEffect, useRef, useState } from 'react';
import { BGM_PLAYING, RECORDS_PLAYING } from '@/lib/youtube';
import { RecordCover } from './RecordCover';
import type { RecordEntry } from './recordEntry';
import styles from './records.module.css';

type Playback = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'blocked' | 'error';
type YouTubePlayer = InstanceType<NonNullable<Window['YT']>['Player']>;

export function RecordDeck({ entry, request, hasPrevious, hasNext, onPrevious, onNext }: {
  entry?: RecordEntry; request: number; hasPrevious: boolean; hasNext: boolean;
  onPrevious: () => void; onNext: () => void;
}) {
  const [activated, setActivated] = useState(request > 0);
  const [playback, setPlayback] = useState<Playback>(request > 0 ? 'loading' : 'idle');
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const ready = useRef(false);
  const wantsPlayback = useRef(request > 0);
  const previousRequest = useRef(request);
  const videoId = entry?.youtubeId;

  const play = () => {
    wantsPlayback.current = true;
    setActivated(true);
    if (!ready.current) setPlayback('loading');
    else player.current?.playVideo();
  };

  useEffect(() => {
    if (previousRequest.current === request) return;
    previousRequest.current = request;
    if (request > 0) play();
  }, [request]);

  useEffect(() => {
    const pause = () => {
      wantsPlayback.current = false;
      if (ready.current) player.current?.pauseVideo();
    };
    window.addEventListener(BGM_PLAYING, pause);
    return () => window.removeEventListener(BGM_PLAYING, pause);
  }, []);

  useEffect(() => {
    if (!activated || !videoId || !holder.current) return;
    const container = holder.current;
    const mount = document.createElement('div');
    container.replaceChildren(mount);
    let cancelled = false;
    const fail = () => { if (!cancelled) setPlayback('error'); };
    const timeout = window.setTimeout(fail, 15000);
    const init = () => {
      if (cancelled || player.current || !window.YT?.Player) return;
      player.current = new window.YT.Player(mount, {
        videoId,
        playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => {
            if (cancelled) return;
            window.clearTimeout(timeout);
            ready.current = true;
            if (wantsPlayback.current) player.current?.playVideo();
            else setPlayback('paused');
          },
          onStateChange: ({ data }: { data: number }) => {
            if (cancelled) return;
            switch (data) {
              case 0: setPlayback('ended'); break;
              case 1:
                setPlayback('playing');
                window.dispatchEvent(new Event(RECORDS_PLAYING));
                break;
              case 2: setPlayback('paused'); break;
              case 3: setPlayback('loading'); break;
            }
          },
          onAutoplayBlocked: () => { if (!cancelled) setPlayback('blocked'); },
          onError: () => {
            window.clearTimeout(timeout);
            fail();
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
  }, [activated, videoId]);

  const playing = playback === 'playing';
  const pause = () => {
    wantsPlayback.current = false;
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
          {entry.note && <p className={styles.note}>{entry.note}</p>}
          <div className={styles.controls}>
            <button type="button" aria-label="이전 곡" disabled={!hasPrevious} onClick={onPrevious}>◂◂</button>
            <button type="button" className={styles.primary} aria-label={playing ? '일시정지' : '재생'}
              disabled={playback === 'error' || playback === 'loading'}
              onClick={playing ? pause : play}>{playing ? 'Ⅱ' : '▶'}</button>
            <button type="button" aria-label="다음 곡" disabled={!hasNext} onClick={onNext}>▸▸</button>
          </div>
          {playback === 'blocked' && <p className={styles.playerHint}>재생 버튼을 한 번 더 눌러 주세요.</p>}
          {playback === 'error' && <p className={styles.playerHint}>이 페이지에서 영상을 재생할 수 없어요.</p>}
        </> : <div className={styles.emptyDeck}>
          <h2>턴테이블</h2>
          <p>모아둔 곡을 고르면 여기서 재생돼요.</p>
        </div>}
      </div>
      {entry && (
        <div className={styles.video}>
          <div ref={holder} className={styles.videoFrame} hidden={!activated} />
          {!activated && <button type="button" className={styles.videoPreview} aria-label="유튜브 영상 재생" onClick={play}>
            <RecordCover videoId={videoId} /><span aria-hidden="true">▶</span>
          </button>}
          <a href={'https://www.youtube.com/watch?v=' + entry.youtubeId} target="_blank" rel="noreferrer">YouTube에서 듣기 ↗</a>
        </div>
      )}
    </section>
  );
}
