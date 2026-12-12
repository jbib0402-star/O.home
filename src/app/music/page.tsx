'use client';

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAuth } from '@/lib/auth';
import { RoadItem, ROAD_SEED } from '@/lib/galleryStore';
import { useLocalList, newId, fmtDate } from '@/lib/postStore';
import { filterSection, sectionSetter } from '@/lib/sectionStore';
import { BGM_PLAYING, MUSIC_PLAYING, youtubeVideoId } from '@/lib/youtube';
import { useMenuSettings, MenuPerm } from '@/lib/menuStore';
import { KInput, KTextarea, SearchBar } from '@/components/ui/Kit';
import { Modal, ConfirmModal } from '@/components/ui/Modal';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';
import { useToast } from '@/components/ui/Toast';
import { putBlob, useBlobUrl } from '@/lib/blobStore';
import { getSetting, setSetting, onSettingChange } from '@/lib/settingStore';
import styles from './music.module.css';

const MUSIC_SEC = '__music__';
const QUICK_KEY = 'ohome.quickmusic.v1';
const QUICK_META_KEY = 'ohome.quickmusic.meta.v1';
const DAY = 24 * 60 * 60 * 1000;
type QuickMeta = { title: string; bgId?: string; expiresAt?: string };
type Draft = { url: string; title: string; artist: string; note: string; folder: string };
type ListSort = 'manual' | 'recent' | 'title';
const FOLDER_KEY = 'ohome.musicfolders.v1';
type RepeatMode = 'none' | 'one' | 'all';
type YTState = { data: number };
type YTPlayer = {
  loadVideoById: (id: string) => void; cueVideoById: (id: string) => void;
  playVideo: () => void; pauseVideo: () => void; stopVideo: () => void;
  getCurrentTime: () => number; getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void; destroy: () => void;
};
const EMPTY: Draft = { url: '', title: '', artist: '', note: '', folder: '' };
const clamp = (n: number) => Math.max(0, Number.isFinite(n) ? n : 0);
const clock = (seconds: number) => {
  const s = Math.floor(clamp(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function MusicPlayerPage({ temporary = false }: { temporary?: boolean }) {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const [menuSet] = useMenuSettings();
  // 24H 플레이리스트는 서버에 올리지 않고, 로그인한 회원별 브라우저 저장소만 사용한다.
  // 같은 컴퓨터를 함께 써도 계정 id가 다르면 서로의 목록/만료시간이 섞이지 않는다.
  const quickKey = temporary && user ? `${QUICK_KEY}.${user.id}` : QUICK_KEY;
  const quickMetaKey = temporary && user ? `${QUICK_META_KEY}.${user.id}` : QUICK_META_KEY;
  const [all, setAll, quickLoaded] = useLocalList<RoadItem>(temporary ? quickKey : 'ohome.road.v1', ROAD_SEED);
  const source = temporary ? all : filterSection(all, MUSIC_SEC);
  const items = source.filter(it => it.music && !!it.youtubeId)
    .sort((a, b) => (a.musicOrder ?? Number.MAX_SAFE_INTEGER) - (b.musicOrder ?? Number.MAX_SAFE_INTEGER)
      || b.date.localeCompare(a.date));
  const setItems = temporary ? setAll : sectionSetter(all, MUSIC_SEC, setAll);
  const [theater, setTheater] = useState(false);
  const [playbackHint, setPlaybackHint] = useState('');
  const [query, setQuery] = useState('');
  const [listView, setListView] = useState<'ticket' | 'compact'>('ticket');
  const [sort, setSort] = useState<ListSort>('manual');
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [savedFolders, setSavedFolders] = useState<string[]>([]);
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [jumpToCurrent, setJumpToCurrent] = useState(0);
  const folders = [...new Set([...savedFolders, ...items.map(item => item.musicFolder).filter((name): name is string => !!name)])].sort((a, b) => a.localeCompare(b, 'ko'));
  const compact = !temporary && listView === 'compact';
  const ticketMode = !temporary && !compact;
  useEffect(() => {
    if (temporary) return;
    const read = () => setSavedFolders(getSetting<string[]>(FOLDER_KEY, []));
    read();
    return onSettingChange(key => { if (key === FOLDER_KEY) read(); });
  }, [temporary]);
  useEffect(() => {
    if (temporary) return;
    try { if (localStorage.getItem('ohome.musicview.v1') === 'compact') setListView('compact'); } catch {}
  }, [temporary]);
  const changeView = (view: 'ticket' | 'compact') => {
    setListView(view);
    try { localStorage.setItem('ohome.musicview.v1', view); } catch {}
  };
  const [browsedTicket, setBrowsedTicket] = useState<{
    id: string; currentId?: string;
  }>();
  const ticketListRef = useRef<HTMLDivElement>(null);
  const lastWheelStep = useRef(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressTicketClick = useRef(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(80);
  const [repeat, setRepeat] = useState<RepeatMode>('none');
  const [shuffle, setShuffle] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoadItem | null>(null);
  const [deleting, setDeleting] = useState<RoadItem | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [quickMeta, setQuickMeta] = useState<QuickMeta>({ title: 'ONE-DAY PLAYLIST' });
  const [quickSettings, setQuickSettings] = useState(false);
  const [quickClear, setQuickClear] = useState(false);
  const [quickTitle, setQuickTitle] = useState('ONE-DAY PLAYLIST');
  const [now, setNow] = useState(Date.now());
  const quickFileRef = useRef<HTMLInputElement>(null);
  const quickBg = useBlobUrl(temporary ? quickMeta.bgId : undefined);
  const playerRef = useRef<YTPlayer | null>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const playerReady = useRef(false);
  const pendingTrack = useRef<string | null>(null);
  const itemsRef = useRef(items);
  const currentRef = useRef(currentId);
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  itemsRef.current = items;
  currentRef.current = currentId;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;

  // 예전 관리자 전용 버전의 공용 로컬 키가 남아 있으면 관리자 계정에 한 번만 승계한다.
  // 회원 계정은 항상 빈 개인 목록에서 시작하므로 다른 사람의 기존 목록을 가져가지 않는다.
  useEffect(() => {
    if (!temporary || !user || !quickLoaded || !isAdmin) return;
    try {
      if (localStorage.getItem(quickKey) == null) {
        const legacy = localStorage.getItem(QUICK_KEY);
        if (legacy) {
          const parsed = JSON.parse(legacy) as RoadItem[];
          if (Array.isArray(parsed)) {
            setAll(parsed);
            localStorage.removeItem(QUICK_KEY);
          }
        }
      }
    } catch { /* 이전 데이터가 깨졌으면 새 개인 목록 사용 */ }
  }, [temporary, user, quickLoaded, isAdmin, quickKey, setAll]);

  useEffect(() => {
    if (!temporary || !user) return;
    try {
      let raw = localStorage.getItem(quickMetaKey);
      if (!raw && isAdmin) {
        raw = localStorage.getItem(QUICK_META_KEY);
        if (raw) {
          localStorage.setItem(quickMetaKey, raw);
          localStorage.removeItem(QUICK_META_KEY);
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw) as QuickMeta;
        setQuickMeta(parsed);
        setQuickTitle(parsed.title || 'ONE-DAY PLAYLIST');
      } else {
        setQuickMeta({ title: 'ONE-DAY PLAYLIST' });
        setQuickTitle('ONE-DAY PLAYLIST');
      }
    } catch { /* 기본값 */ }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [temporary, user, isAdmin, quickMetaKey]);

  useEffect(() => {
    if (!temporary || !quickMeta.expiresAt || new Date(quickMeta.expiresAt).getTime() > now) return;
    setAll([]);
    const clean = { title: quickMeta.title || 'ONE-DAY PLAYLIST', bgId: quickMeta.bgId };
    setQuickMeta(clean);
    try { localStorage.setItem(quickMetaKey, JSON.stringify(clean)); } catch { /* 무시 */ }
    playerRef.current?.stopVideo();
    setCurrentId(null);
  }, [temporary, quickMeta, now, setAll, quickMetaKey]);

  const saveQuickMeta = (next: QuickMeta) => {
    setQuickMeta(next);
    try { localStorage.setItem(quickMetaKey, JSON.stringify(next)); } catch { /* 무시 */ }
  };
  const timeLeft = quickMeta.expiresAt ? Math.max(0, new Date(quickMeta.expiresAt).getTime() - now) : 0;
  const timeLeftText = quickMeta.expiresAt
    ? `${String(Math.floor(timeLeft / 3600000)).padStart(2, '0')}:${String(Math.floor(timeLeft / 60000) % 60).padStart(2, '0')}:${String(Math.floor(timeLeft / 1000) % 60).padStart(2, '0')}`
    : '첫 곡 추가 후 24:00:00';

  const allow = (p: MenuPerm) => (p === 'admin' ? isAdmin : p === 'member' ? !!user : true);
  const canAdd = temporary ? !!user : !!user && allow(menuSet.roadUpload);
  const current = items.find(it => it.id === currentId) ?? items[0] ?? null;
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const filtered = items.filter(it => (temporary || folderFilter === null || (it.musicFolder ?? '') === folderFilter)
      && (!q || [it.title, it.artist, it.note].some(v => v?.toLocaleLowerCase().includes(q))));
    if (!temporary && sort === 'recent') filtered.sort((a, b) => b.date.localeCompare(a.date));
    if (!temporary && sort === 'title') filtered.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    return filtered;
  }, [items, query, temporary, folderFilter, sort]);
  useEffect(() => {
    if (!jumpToCurrent || !compact) return;
    const list = ticketListRef.current;
    const row = list?.querySelector<HTMLElement>('[data-selected="true"]');
    if (list && row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }, [jumpToCurrent, compact]);

  useEffect(() => {
    if (!items.length) { setCurrentId(null); return; }
    if (!currentId || !items.some(it => it.id === currentId)) setCurrentId(items[0].id);
  }, [items, currentId]);

  const moveTrack = useCallback((direction: 1 | -1, autoplay = true) => {
    const list = itemsRef.current;
    if (!list.length) return;
    const now = list.findIndex(it => it.id === currentRef.current);
    let next = now;
    if (shuffleRef.current && list.length > 1) {
      do { next = Math.floor(Math.random() * list.length); } while (next === now);
    } else {
      next = now + direction;
      if (next < 0 || next >= list.length) {
        if (repeatRef.current !== 'all') { playerRef.current?.stopVideo(); setPlaying(false); return; }
        next = next < 0 ? list.length - 1 : 0;
      }
    }
    const track = list[next] ?? list[0];
    setBrowsedTicket(undefined);
    setPlaybackHint('');
    setCurrentId(track.id);
    currentRef.current = track.id;
    if (!playerReady.current && autoplay) pendingTrack.current = track.youtubeId!;
    else if (autoplay) playerRef.current?.loadVideoById(track.youtubeId!);
    else playerRef.current?.cueVideoById(track.youtubeId!);
  }, []);

  const hasTrack = !!current;
  useEffect(() => {
    const screen = screenRef.current;
    if (!hasTrack || !screen) return;
    let cancelled = false;
    const init = () => {
      const track = itemsRef.current.find(item => item.id === currentRef.current) ?? itemsRef.current[0];
      if (cancelled || playerRef.current || !window.YT?.Player || !track?.youtubeId) return;
      const mount = document.createElement('div');
      screen.replaceChildren(mount);
      playerRef.current = new window.YT.Player(mount, {
        videoId: track.youtubeId,
        playerVars: { rel: 0, playsinline: 1, controls: 1, origin: window.location.origin },
        events: {
          onReady: () => {
            if (cancelled) return;
            playerReady.current = true;
            setReady(true);
            playerRef.current?.setVolume(volume);
            const requested = pendingTrack.current;
            pendingTrack.current = null;
            if (requested) playerRef.current?.loadVideoById(requested);
          },
          onStateChange: (event: YTState) => {
            if (cancelled || !window.YT) return;
            if (event.data === window.YT.PlayerState.PLAYING) {
              setPlaying(true);
              setPlaybackHint('');
              if (!temporary) window.dispatchEvent(new Event(MUSIC_PLAYING));
            }
            if (event.data === window.YT.PlayerState.PAUSED) setPlaying(false);
            if (event.data === window.YT.PlayerState.ENDED) {
              setPlaying(false);
              if (repeatRef.current === 'one' && currentRef.current) {
                const same = itemsRef.current.find(it => it.id === currentRef.current);
                if (same?.youtubeId) playerRef.current?.loadVideoById(same.youtubeId);
              } else moveTrack(1);
            }
          },
          onAutoplayBlocked: () => {
            if (!cancelled && !temporary) setPlaybackHint('영상의 재생 버튼을 눌러 시작해 주세요.');
          },
          onError: () => {
            if (cancelled) return;
            setPlaying(false);
            if (!temporary) setPlaybackHint('여기서 재생할 수 없는 영상입니다.');
          },
        },
      });
    };
    const prior = window.onYouTubeIframeAPIReady;
    const onApiReady = () => { prior?.(); init(); };
    if (window.YT?.Player) init();
    else {
      window.onYouTubeIframeAPIReady = onApiReady;
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        document.head.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
      if (window.onYouTubeIframeAPIReady === onApiReady) window.onYouTubeIframeAPIReady = prior;
      playerReady.current = false;
      pendingTrack.current = null;
      playerRef.current?.destroy();
      playerRef.current = null;
      screen.replaceChildren();
      setReady(false);
      setPlaying(false);
    };
    // 기존 iframe은 영상 선택과 극장 모드 전환에 관계없이 유지한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTrack, moveTrack, temporary]);

  useEffect(() => {
    if (temporary) return;
    const pause = () => {
      pendingTrack.current = null;
      if (playerReady.current) playerRef.current?.pauseVideo();
    };
    window.addEventListener(BGM_PLAYING, pause);
    return () => window.removeEventListener(BGM_PLAYING, pause);
  }, [temporary]);

  useEffect(() => {
    if (!theater) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTheater(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [theater]);

  useEffect(() => {
    if (!ready || !playing) return;
    const timer = window.setInterval(() => {
      setElapsed(clamp(playerRef.current?.getCurrentTime() ?? 0));
      setDuration(clamp(playerRef.current?.getDuration() ?? 0));
    }, 500);
    return () => window.clearInterval(timer);
  }, [ready, playing]);

  const selectTrack = (item: RoadItem) => {
    setBrowsedTicket(undefined);
    setCurrentId(item.id);
    currentRef.current = item.id;
    setElapsed(0);
    setDuration(0);
    setPlaybackHint('');
    if (playerReady.current) playerRef.current?.loadVideoById(item.youtubeId!);
    else pendingTrack.current = item.youtubeId!;
  };
  const togglePlay = () => playing ? playerRef.current?.pauseVideo() : playerRef.current?.playVideo();
  const changeVolume = (next: number) => { setVolumeState(next); playerRef.current?.setVolume(next); };
  const cycleRepeat = () => setRepeat(v => v === 'none' ? 'one' : v === 'one' ? 'all' : 'none');
  const repeatLabel = repeat === 'one' ? '한 곡 반복' : repeat === 'all' ? '전체 반복' : '반복 없음';

  const startAdd = () => { setEditing(null); setDraft({ ...EMPTY, folder: folderFilter ?? '' }); setModalOpen(true); };
  const addFromLink = async () => {
    if (quickAdding) return;
    const youtubeId = youtubeVideoId(quickUrl);
    if (!youtubeId) { toast('올바른 유튜브 영상 링크를 입력해 주세요'); return; }
    if (items.some(item => item.youtubeId === youtubeId)) { toast('이미 재생목록에 있는 노래입니다'); return; }
    setQuickAdding(true);
    try {
      const response = await fetch(`/api/youtube-meta?id=${encodeURIComponent(youtubeId)}`);
      const meta = response.ok ? await response.json() as { title?: string; author?: string } : {};
      const expiresAt = temporary
        ? (quickMeta.expiresAt ?? new Date(Date.now() + DAY).toISOString())
        : undefined;
      const item: RoadItem = {
        id: newId(), ...(temporary ? {} : { secId: MUSIC_SEC }), music: true, musicOrder: items.length,
        title: meta.title?.trim() || 'YouTube 영상', artist: meta.author?.trim() || '', note: '', youtubeId,
        ...(!temporary && folderFilter ? { musicFolder: folderFilter } : {}),
        author: user!.nickname, authorId: user!.id, date: new Date().toISOString(),
        ph: '', ratio: '16 / 9', fold: null, comments: [], visibility: 'public',
      };
      setItems([...items.map((it, index) => ({ ...it, musicOrder: index })), item]);
      if (temporary && expiresAt !== quickMeta.expiresAt) saveQuickMeta({ ...quickMeta, expiresAt });
      if (!currentId) setCurrentId(item.id);
      setQuickUrl('');
      toast('링크를 재생목록에 추가했습니다');
    } catch {
      toast('곡 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요');
    } finally {
      setQuickAdding(false);
    }
  };
  const startEdit = (item: RoadItem) => {
    setEditing(item);
    setDraft({ url: item.youtubeId ? `https://youtu.be/${item.youtubeId}` : '', title: item.title, artist: item.artist ?? '', note: item.note ?? '', folder: item.musicFolder ?? '' });
    setModalOpen(true);
  };
  const closeModal = () => { setModalOpen(false); setEditing(null); setDraft(EMPTY); };
  const save = () => {
    const youtubeId = youtubeVideoId(draft.url);
    if (!youtubeId) { toast('올바른 유튜브 링크를 입력해 주세요'); return; }
    if (!draft.title.trim()) { toast('곡 제목을 입력해 주세요'); return; }
    if (editing) {
      setAll(all.map(it => it.id === editing.id ? { ...it, youtubeId, title: draft.title.trim(), artist: draft.artist.trim(), note: draft.note.trim(), ...(!temporary ? { musicFolder: draft.folder } : {}) } : it));
      if (editing.id === currentId) playerRef.current?.cueVideoById(youtubeId);
      toast('곡 정보를 수정했습니다');
    } else {
      const expiresAt = temporary
        ? (quickMeta.expiresAt ?? new Date(Date.now() + DAY).toISOString())
        : undefined;
      const item: RoadItem = {
        id: newId(), ...(temporary ? {} : { secId: MUSIC_SEC }), music: true, musicOrder: items.length,
        title: draft.title.trim(), artist: draft.artist.trim(), note: draft.note.trim(), youtubeId,
        ...(!temporary && draft.folder ? { musicFolder: draft.folder } : {}),
        author: user!.nickname, authorId: user!.id, date: new Date().toISOString(),
        ph: '', ratio: '16 / 9', fold: null, comments: [], visibility: 'public',
      };
      // 구형 곡은 순서 필드가 없으므로, 새 곡을 붙일 때 현재 표시 순서도 함께 확정한다.
      setItems([...items.map((it, index) => ({ ...it, musicOrder: index })), item]);
      if (temporary && expiresAt !== quickMeta.expiresAt) saveQuickMeta({ ...quickMeta, expiresAt });
      if (!currentId) setCurrentId(item.id);
      toast('재생목록에 노래를 추가했습니다');
    }
    closeModal();
  };

  const canReorder = temporary ? !!user : isAdmin;
  const reorder = (fromId: string, targetId: string) => {
    if (!canReorder || fromId === targetId) return;
    const next = [...items];
    const from = next.findIndex(it => it.id === fromId);
    const to = next.findIndex(it => it.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setItems(next.map((it, index) => ({ ...it, musicOrder: index })));
  };

  const browsing = browsedTicket?.currentId === current?.id ? browsedTicket : undefined;
  const ticket = visible.find(item => item.id === browsing?.id)
    ?? visible.find(item => item.id === current?.id) ?? visible[0];
  const ticketIndex = visible.findIndex(item => item.id === ticket?.id);
  const firstTicket = Math.max(0, ticketIndex - 3);
  const tickets = ticketMode ? visible.slice(firstTicket, ticketIndex + 4) : visible;

  const focusTicket = (item: RoadItem) => {
    setBrowsedTicket({ id: item.id, currentId: current?.id });
  };

  const moveTicket = (direction: -1 | 1) => {
    const next = visible[ticketIndex + direction];
    if (next) focusTicket(next);
  };

  const onTicketWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const direction = event.deltaY < 0 ? -1 : 1;
    if (!visible[ticketIndex + direction] || ticketIndex < 0) return;
    event.preventDefault();
    if (Math.abs(event.deltaY) < 2 && event.deltaMode === 0) return;
    if (event.timeStamp - lastWheelStep.current < 160 && lastWheelStep.current !== 0) return;
    lastWheelStep.current = event.timeStamp;
    moveTicket(direction);
  });

  useEffect(() => {
    const list = ticketListRef.current;
    if (!list || !ticketMode) return;
    const listener = (event: WheelEvent) => onTicketWheel(event);
    list.addEventListener('wheel', listener, { passive: false });
    return () => list.removeEventListener('wheel', listener);
  }, [ticketMode, theater]);

  const quickAddForm = canAdd && (
    <form className={temporary ? "music-quick-add" : styles.quickAdd} onSubmit={e => { e.preventDefault(); void addFromLink(); }}>
      <label htmlFor="music-quick-url">{temporary ? 'YOUTUBE LINK' : '유튜브 링크'}</label>
      <div>
        <KInput id="music-quick-url" value={quickUrl} placeholder="유튜브 영상 주소를 붙여넣으세요"
          onChange={e => setQuickUrl(e.target.value)} />
        <button className="btn btn-dark" type="submit" disabled={quickAdding || !quickUrl.trim()}>
          {quickAdding ? '불러오는 중…' : '올리기'}
        </button>
      </div>
      {temporary && <small>링크만 넣으면 제목과 채널명이 자동으로 등록됩니다.</small>}
    </form>
  );

  return (
    <section className={`page music-page ${temporary ? 'quick-music-page' : styles.cinema}`}
      data-music-cinema={!temporary || undefined} data-theater={!temporary && theater}
      style={temporary && quickBg ? { '--quick-bg': `url("${quickBg}")` } as CSSProperties : undefined}>
      <div className="page-head music-page-head">
        <PageTitle>{temporary ? quickMeta.title : 'MUSIC'}</PageTitle>
        {temporary ? <p className="quick-expiry">24H TEMPORARY · 남은 시간 {timeLeftText}</p>
          : <EditableDesc k="music-desc" def="좋아하는 노래를 모았습니다" />}
        {temporary && user && <div className="head-actions">
          <button className="btn btn-ghost" onClick={() => { setQuickTitle(quickMeta.title); setQuickSettings(true); }}>PLAYLIST SETTING</button>
          <button className="btn btn-ghost" disabled={!items.length} onClick={() => setQuickClear(true)}>EMPTY</button>
        </div>}
      </div>

      <div className={temporary ? styles.temporaryLayout : styles.layout}>
        <div className={temporary ? 'panel music-deck' : styles.stage}>
          <div className={temporary ? 'music-screen' : styles.screen}>
            <div ref={screenRef} className={styles.videoHost} />
            {!temporary && !current && <div className={styles.emptyScreen}>등록된 영상이 없습니다.</div>}
          </div>
          {temporary ? <div className="music-now">
            {current ? <>
              <span className="music-eyebrow">● NOW PLAYING</span>
              <h2>{current.title}</h2>
              {current.artist && <p>{current.artist}</p>}
              {current.note && <small>{current.note}</small>}
              <div className="music-progress-row">
                <input aria-label="재생 위치" type="range" min={0} max={Math.max(duration, 1)} step={1} value={Math.min(elapsed, Math.max(duration, 1))}
                  onChange={e => { const v = Number(e.target.value); setElapsed(v); playerRef.current?.seekTo(v, true); }} />
                <span>{clock(elapsed)} / {clock(duration)}</span>
              </div>
              <div className="music-controls">
                <button aria-label="이전 곡" onClick={() => moveTrack(-1)}>│◀</button>
                <button className="primary" aria-label={playing ? '일시정지' : '재생'} onClick={togglePlay}>{playing ? 'Ⅱ' : '▶'}</button>
                <button aria-label="다음 곡" onClick={() => moveTrack(1)}>▶│</button>
                <label className="music-volume">♪<input aria-label="음량" type="range" min={0} max={100} value={volume}
                  onChange={e => changeVolume(Number(e.target.value))} /><span>{volume}</span></label>
              </div>
              <div className="music-modes">
                <button className={repeat !== 'none' ? 'on' : ''} onClick={cycleRepeat}>↻ {repeatLabel}</button>
                <button className={shuffle ? 'on' : ''} onClick={() => setShuffle(v => !v)}>⌘ 랜덤</button>
              </div>
            </> : <div className="music-player-empty"><b>재생목록이 비어 있습니다</b><span>유튜브 주소로 노래를 추가해 주세요</span></div>}
          </div> : <>
            <div className={styles.caption}>
              {current && <div>
                <h2>{current.title}</h2>
                {current.artist && <p>{current.artist}</p>}
                {current.note && <p className={styles.note}>{current.note}</p>}
              </div>}
              {current && <div className={styles.controls}>
                <button type="button" onClick={() => moveTrack(-1)}>이전</button>
                <button type="button" onClick={() => moveTrack(1)}>다음</button>
                <button type="button" aria-controls="music-cinema-playlist" aria-expanded={!theater}
                  className={styles.theater} onClick={() => setTheater(value => !value)}>
                  {theater ? '재생목록 펼치기' : '극장 모드'}
                </button>
              </div>}
            </div>
            {current && <div className={styles.options}>
              <button type="button" onClick={cycleRepeat}>↻ {repeatLabel}</button>
              <button type="button" aria-pressed={shuffle} onClick={() => setShuffle(value => !value)}>랜덤</button>
              <a href={'https://www.youtube.com/watch?v=' + current.youtubeId} target="_blank" rel="noreferrer">YouTube에서 보기 ↗</a>
            </div>}
            {playbackHint && <p role="status" className={styles.playbackHint}>{playbackHint}</p>}
          </>}
        </div>

        <div className={temporary ? 'panel music-list' : styles.playlist} id={temporary ? undefined : 'music-cinema-playlist'}
          hidden={!temporary && theater} aria-label={temporary ? undefined : '재생목록'} role={temporary ? undefined : 'region'}>
          {temporary && quickAddForm}
          <div className={temporary ? 'music-list-head' : styles.listHead}>
            <div><b>{temporary ? 'PLAYLIST' : '재생목록'}</b><span>{items.length}{temporary ? ' SONGS' : '개'}</span></div>
            {temporary ? <div className="music-list-tools">
              {canAdd && <button className="btn btn-dark" onClick={startAdd}>＋ ADD SONG</button>}
              <SearchBar onSearch={setQuery} />
            </div> : canAdd && <button className={styles.add} onClick={startAdd}>＋ 영상 추가</button>}
          </div>
          {!temporary && <div className={styles.listTools}>
            <div className={styles.toolRow}>
              <button type="button" aria-pressed={!compact} onClick={() => changeView('ticket')}>티켓형</button>
              <button type="button" aria-pressed={compact} onClick={() => changeView('compact')}>목록형</button>
              <button type="button" disabled={!current} onClick={() => {
                setQuery(''); setFolderFilter(null); setBrowsedTicket(undefined); setJumpToCurrent(n => n + 1);
              }}>재생 곡 위치</button>
            </div>
            <input type="search" aria-label="음악 검색" placeholder="곡 제목 · 아티스트 검색" value={query} onChange={e => setQuery(e.target.value)} />
            <div className={styles.toolRow}>
              <select aria-label="폴더 선택" value={folderFilter === null ? 'all' : 'folder:' + folderFilter}
                onChange={e => setFolderFilter(e.target.value === 'all' ? null : e.target.value.slice(7))}>
                <option value="all">전체 폴더</option>
                <option value="folder:">미분류</option>
                {folders.map(folder => <option key={folder} value={'folder:' + folder}>{folder}</option>)}
              </select>
              {isAdmin && <button type="button" onClick={() => { setFolderName(''); setFolderOpen(true); }}>＋ 폴더</button>}
            </div>
            <div className={styles.toolRow}>
              <select aria-label="목록 정렬" value={sort} onChange={e => setSort(e.target.value as ListSort)}>
                <option value="manual">직접 지정 순서</option>
                <option value="recent">최신 등록순</option>
                <option value="title">제목순</option>
              </select>
              <small>{visible.length} / {items.length}곡</small>
            </div>
          </div>}
          <div className={temporary ? styles.temporaryLayout : styles.tickets} tabIndex={ticketMode ? -1 : undefined}
            onKeyDown={!ticketMode ? undefined : event => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                moveTicket(event.key === 'ArrowUp' ? -1 : 1);
              }
            }}>
          <div className={temporary ? styles.temporaryLayout : compact ? styles.compactWindow : styles.ticketWindow} ref={temporary ? undefined : ticketListRef}
            hidden={ticketMode && !ticket}
            onTouchStart={!ticketMode ? undefined : event => {
              suppressTicketClick.current = false;
              if ((event.target as Element).closest('button')?.closest('[data-music-actions]')) {
                touchStart.current = null;
                return;
              }
              const touch = event.touches.length === 1 ? event.touches[0] : null;
              touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
            }}
            onTouchEnd={!ticketMode ? undefined : event => {
              const start = touchStart.current;
              touchStart.current = null;
              if (!start) return;
              const touch = event.changedTouches[0];
              const dy = touch.clientY - start.y;
              if (Math.abs(dy) < 24 || Math.abs(dy) <= Math.abs(touch.clientX - start.x)) return;
              suppressTicketClick.current = true;
              moveTicket(dy < 0 ? 1 : -1);
            }}
            onTouchCancel={!ticketMode ? undefined : () => { touchStart.current = null; }}
            onClickCapture={!ticketMode ? undefined : event => {
              if (suppressTicketClick.current && event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch') {
                event.stopPropagation();
              }
              suppressTicketClick.current = false;
            }}>
          {tickets.map((item, index) => {
            const offset = firstTicket + index - ticketIndex;
            const centered = offset === 0;
            const outside = Math.abs(offset) > 2;
            const order = items.findIndex(track => track.id === item.id);
            const active = current?.id === item.id;
            const canEdit = temporary ? !!user : isAdmin || (!!item.authorId && item.authorId === user?.id);
            const canDelete = temporary ? !!user : isAdmin || canEdit;
            return (
              <article className={temporary ? `music-item ${active ? 'active' : ''}` : compact ? styles.compactRow : styles.row} data-selected={active} key={item.id}
                data-centered={ticketMode && centered || undefined}
                aria-hidden={ticketMode && outside || undefined}
                style={!ticketMode ? undefined : {
                  '--ticket-offset': `${offset === 0 ? 0 : Math.sign(offset) * (38 + Math.abs(offset) * 63)}px`,
                } as CSSProperties}
                onDragOver={e => { if (temporary && canReorder) e.preventDefault(); }}
                onDrop={() => { if (temporary && dragId) reorder(dragId, item.id); setDragId(null); }}>
                {temporary && canReorder && <span className="music-grip" aria-label="순서 변경" draggable
                  onDragStart={() => setDragId(item.id)} onDragEnd={() => setDragId(null)}>⠿</span>}
                <button className={temporary ? "music-summary" : styles.summary} aria-current={!temporary && active ? true : undefined} type="button" tabIndex={ticketMode && outside ? -1 : undefined}
                  onClick={() => !ticketMode || centered ? selectTrack(item) : focusTicket(item)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`https://i.ytimg.com/vi/${item.youtubeId}/mqdefault.jpg`} alt="" loading={compact ? 'lazy' : undefined} />
                  <span className={temporary ? "music-copy" : styles.copy}><b>{item.title}</b>{item.artist && <span>{item.artist}</span>}{compact && item.musicFolder && <span>{item.musicFolder}</span>}{temporary && item.note && <small>{item.note}</small>}</span>
                  {!temporary && active && <span className={styles.ticketMark} aria-hidden="true" />}
                </button>
                {temporary && active && <span className="music-playing-badge">NOW PLAYING</span>}
                {temporary && <span className="music-row-date">{fmtDate(item.date)}</span>}
                {(!ticketMode || centered) && (canEdit || canDelete || (!temporary && canReorder)) && <span data-music-actions className={temporary ? "music-actions" : styles.actions}>
                  {!temporary && canReorder && sort === 'manual' && <>
                    <button type="button" aria-label="재생 순서 앞으로" disabled={order <= 0} onClick={() => reorder(item.id, items[order - 1].id)}>↑</button>
                    <button type="button" aria-label="재생 순서 뒤로" disabled={order >= items.length - 1} onClick={() => reorder(item.id, items[order + 1].id)}>↓</button>
                  </>}
                  {canEdit && <button onClick={() => startEdit(item)}>{temporary ? 'EDIT' : '수정'}</button>}
                  {canDelete && <button type="button" aria-label={item.title + ' 삭제'} onClick={() => setDeleting(item)}>{temporary ? 'DELETE' : '삭제'}</button>}
                </span>}
              </article>
            );
          })}
          </div>
          {ticketMode && ticket && <div className={styles.ticketNav}>
            <button type="button" aria-label="이전 티켓" onClick={() => moveTicket(-1)} disabled={ticketIndex <= 0}>⌃</button>
            <span aria-live="polite" aria-atomic="true">{ticketIndex + 1} / {visible.length}</span>
            <button type="button" aria-label="다음 티켓" onClick={() => moveTicket(1)} disabled={ticketIndex >= visible.length - 1}>⌄</button>
          </div>}
          {visible.length === 0 && <div className={temporary ? 'music-empty' : styles.listEmpty}>
            {query || folderFilter !== null ? '조건에 맞는 노래가 없습니다' : '등록된 노래가 없습니다'}
          </div>}
          </div>
          {!temporary && quickAddForm}
        </div>
      </div>

      <Modal open={modalOpen} onClose={closeModal} small title={editing ? '노래 수정' : '노래 추가'}
        desc="유튜브 일반·단축·Shorts 링크를 사용할 수 있습니다."
        actions={<><button className="btn btn-ghost" onClick={closeModal}>CANCEL</button><button className="btn btn-dark" onClick={save}>SAVE</button></>}>
        <div className="music-form">
          <label><span>YOUTUBE LINK</span><KInput autoFocus value={draft.url} placeholder="https://youtu.be/..." onChange={e => setDraft(v => ({ ...v, url: e.target.value }))} /></label>
          <label><span>SONG</span><KInput value={draft.title} placeholder="곡 제목" onChange={e => setDraft(v => ({ ...v, title: e.target.value }))} /></label>
          <label><span>ARTIST</span><KInput value={draft.artist} placeholder="아티스트 (선택)" onChange={e => setDraft(v => ({ ...v, artist: e.target.value }))} /></label>
          <label><span>MEMO</span><KTextarea rows={2} value={draft.note} placeholder="짧은 메모 (선택)" onChange={e => setDraft(v => ({ ...v, note: e.target.value }))} /></label>
          {!temporary && <label><span>폴더</span><select value={draft.folder} onChange={e => setDraft(v => ({ ...v, folder: e.target.value }))}>
            <option value="">미분류</option>
            {folders.map(folder => <option key={folder} value={folder}>{folder}</option>)}
          </select></label>}
        </div>
      </Modal>

      {!temporary && isAdmin && <Modal open={folderOpen} small title="음악 폴더 만들기" onClose={() => setFolderOpen(false)}
        actions={<><button type="button" className="btn btn-ghost" onClick={() => setFolderOpen(false)}>취소</button>
          <button type="button" className="btn btn-dark" disabled={!folderName.trim()} onClick={() => {
            const name = folderName.trim();
            if (folders.includes(name)) { toast('이미 같은 이름의 폴더가 있습니다'); return; }
            setSetting(FOLDER_KEY, [...savedFolders, name]);
            setFolderFilter(name);
            setFolderOpen(false);
          }}>만들기</button></>}>
        <KInput autoFocus maxLength={40} value={folderName} placeholder="폴더 이름" onChange={e => setFolderName(e.target.value)} />
      </Modal>}

      {temporary && <Modal open={quickSettings} onClose={() => setQuickSettings(false)} small title="임시 플레이리스트 설정"
        desc="배경 이미지는 이 브라우저의 임시 플레이리스트에만 적용됩니다."
        actions={<><button className="btn btn-ghost" onClick={() => setQuickSettings(false)}>CANCEL</button>
          <button className="btn btn-dark" onClick={() => { saveQuickMeta({ ...quickMeta, title: quickTitle.trim() || 'ONE-DAY PLAYLIST' }); setQuickSettings(false); }}>SAVE</button></>}>
        <div className="music-form">
          <label><span>TITLE</span><KInput value={quickTitle} onChange={e => setQuickTitle(e.target.value)} /></label>
          <label><span>BACKGROUND</span>
            <input ref={quickFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
              const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
              const bgId = await putBlob(file); saveQuickMeta({ ...quickMeta, bgId });
            }} />
            <button className="btn btn-ghost" onClick={() => quickFileRef.current?.click()}>IMAGE UPLOAD</button>
          </label>
        </div>
      </Modal>}

      {temporary && <ConfirmModal open={quickClear} title="임시 플레이리스트를 비울까요?"
        body="등록한 곡과 남은 시간이 초기화됩니다." onClose={() => setQuickClear(false)}
        buttons={[
          { label: 'EMPTY', kind: 'accent', onClick: () => {
            setItems([]); saveQuickMeta({ title: quickMeta.title, bgId: quickMeta.bgId });
            playerRef.current?.stopVideo(); setCurrentId(null); setQuickClear(false);
          } },
          { label: 'CANCEL', kind: 'ghost', onClick: () => setQuickClear(false) },
        ]} />}

      <ConfirmModal open={deleting !== null} title="노래를 삭제하시겠습니까?" body={deleting?.title ?? ''} onClose={() => setDeleting(null)}
        buttons={[
          { label: 'DELETE', kind: 'accent', onClick: () => {
            if (!deleting) return;
            const id = deleting.id;
            const next = items.filter(it => it.id !== id);
            setAll(all.filter(it => it.id !== id));
            if (current?.id === id) {
              pendingTrack.current = null;
              currentRef.current = next[0]?.id ?? null;
              setPlaying(false);
              setElapsed(0);
              setDuration(0);
              playerRef.current?.stopVideo();
              setCurrentId(next[0]?.id ?? null);
              if (next[0]?.youtubeId) playerRef.current?.cueVideoById(next[0].youtubeId);
            }
            setBrowsedTicket(undefined);
            setDeleting(null);
          } },
          { label: 'CANCEL', kind: 'ghost', onClick: () => setDeleting(null) },
        ]} />
    </section>
  );
}

export default function MusicPage() {
  return <MusicPlayerPage />;
}
