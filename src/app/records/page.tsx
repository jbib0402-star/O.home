'use client';

import { useDeferredValue, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ConfirmModal } from '@/components/ui/Modal';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';
import { useAuth } from '@/lib/auth';
import { fmtDate, useLocalList } from '@/lib/postStore';
import { RecordEditor } from './RecordEditor';
import { FolderEditor } from './FolderEditor';
import { RecordCover } from './RecordCover';
import { RecordDeck } from './RecordDeck';
import { useRecordAccent } from './recordPalette';
import type { RecordCollectionItem, RecordEntry, RecordFolder } from './recordEntry';
import styles from './records.module.css';

const EMPTY_RECORDS: RecordCollectionItem[] = [];
const ALL = 'all';
const UNFILED = 'unfiled';

export default function RecordsPage() {
  const { user, isAdmin } = useAuth();
  const [entries, setEntries, loaded] = useLocalList('ohome.records.v1', EMPTY_RECORDS);
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query).trim().toLocaleLowerCase();
  const [selection, setSelection] = useState<{ id: string; request: number; restart?: boolean; scope?: string; queueIds?: string[] }>();
  const [picking, setPicking] = useState(false);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [repeatOne, setRepeatOne] = useState(false);
  const [folderFilter, setFolderFilter] = useState(ALL);
  const [folderEditor, setFolderEditor] = useState<{ folder?: RecordFolder }>();
  const [editor, setEditor] = useState<{ entry?: RecordEntry }>();
  const [deleting, setDeleting] = useState<RecordCollectionItem>();
  const deck = useRef<HTMLDivElement>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const latestEntries = useRef(entries);
  latestEntries.current = entries;

  const folders = entries.filter(item => item.kind === 'folder')
    .sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  const foldersById = new Map(folders.map(folder => [folder.id, folder]));
  const folderOf = (entry: RecordEntry) => foldersById.get(entry.folderId ?? '');
  const currentFolder = foldersById.get(folderFilter);
  const activeFilter = currentFolder?.id ?? (folderFilter === UNFILED ? UNFILED : ALL);
  useEffect(() => { if (gallery.current) gallery.current.scrollTop = 0; }, [activeFilter, search]);

  const tracks = entries.filter(item => item.kind !== 'folder')
    .filter(item => item.visibility !== 'private' || isAdmin || item.authorId === user?.id)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const inFolder = tracks.filter(entry => activeFilter === ALL || (folderOf(entry)?.id ?? UNFILED) === activeFilter);
  const tracksById = new Map(tracks.map(entry => [entry.id, entry]));
  const pickedTracks = pickedIds.flatMap(id => tracksById.get(id) ?? []);
  const selected = tracksById.get(selection?.id ?? '') ?? inFolder[0];
  const accent = useRecordAccent(selected?.youtubeId, selected?.imgId);
  const playbackFolder = selected && folderOf(selected);
  // 검색이나 폴더 탭 변경은 듣고 있는 곡의 재생 순서에 영향을 주지 않는다.
  const scope = selection?.id === selected?.id ? selection?.scope : undefined;
  const queueFilter = scope ?? playbackFolder?.id ?? ALL;
  const queueIds = selection?.id === selected?.id ? selection?.queueIds : undefined;
  const queue = queueIds
    ? queueIds.flatMap(id => tracksById.get(id) ?? [])
    : tracks.filter(entry => queueFilter === ALL || (folderOf(entry)?.id ?? UNFILED) === queueFilter);
  const position = queue.findIndex(entry => entry.id === selected?.id);
  const previousTrack = queue[position - 1];
  const nextTrack = queue[position + 1];
  const visible = inFolder.filter(entry =>
    [entry.title, entry.artist, entry.note].some(text => text.toLocaleLowerCase().includes(search)));
  const canEdit = (item: RecordCollectionItem) => !!user && (isAdmin || item.authorId === user.id);
  const togglePick = (id: string) => setPickedIds(ids =>
    ids.includes(id) ? ids.filter(picked => picked !== id) : [...ids, id]);

  const choose = (entry: RecordEntry, reveal = false, restart = false, playbackScope = scope, selectedQueue?: string[]) => {
    setSelection(value => ({ id: entry.id, request: (value?.request ?? 0) + 1, restart, scope: playbackScope, queueIds: selectedQueue }));
    if (reveal && window.matchMedia('(max-width: 760px)').matches) deck.current?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  return (
    <section className={'page ' + styles.page} data-records-page
      style={accent ? { '--record-accent': accent } as CSSProperties : undefined}>
      <header className={'page-head ' + styles.header}>
        <div>
          <PageTitle>레코드 보관함</PageTitle>
          <EditableDesc k="records-desc" def="다시 꺼내 듣고 싶은 노래들" />
        </div>
        {user && <button type="button" className={'btn ' + styles.add} onClick={() => setEditor({})} disabled={!loaded}>
          <span aria-hidden="true">＋</span> 곡 추가
        </button>}
      </header>

      <div className={styles.workspace}>
        <div ref={deck} className={styles.deckAnchor} data-record-deck>
          <RecordDeck key={selected ? 'track' : 'empty'} entry={selected} folder={playbackFolder?.title}
            request={selection?.id === selected?.id ? selection?.request ?? 0 : 0}
            restart={selection?.id === selected?.id && selection?.restart === true}
            hasPrevious={!!previousTrack} hasNext={!!nextTrack && !!selected}
            onPlay={() => { if (selected && selected.id !== selection?.id) setSelection({ id: selected.id, request: 0 }); }}
            onPrevious={() => { if (previousTrack) choose(previousTrack, false, true, scope, queueIds); }}
            onNext={() => { if (nextTrack) choose(nextTrack, false, true, scope, queueIds); }}
            repeatOne={repeatOne} onToggleRepeat={() => setRepeatOne(value => !value)}
            onEnded={() => {
              if (repeatOne && selected) choose(selected, false, true, scope, queueIds);
              else if ((queueIds || scope || playbackFolder) && nextTrack) choose(nextTrack, false, true, scope, queueIds);
            }}
            onSaveBeat={selected && canEdit(selected) ? beat => {
              setEntries(latestEntries.current.map(item =>
                item.kind !== 'folder' && item.id === selected.id && item.youtubeId === selected.youtubeId
                  ? { ...item, beat } : item));
            } : undefined} />
        </div>

        <section className={styles.collection} aria-labelledby="record-collection-heading">
          <header className={styles.collectionHead}>
            <div className={styles.collectionTitle}>
              <h2 id="record-collection-heading">{currentFolder?.title ?? (activeFilter === UNFILED ? '미분류 곡' : '모아둔 곡')}</h2>
              {loaded && <span>{inFolder.length}곡</span>}
            </div>
            {tracks.length > 0 && <input className={styles.search} type="search"
              aria-label="모아둔 곡 검색" placeholder="곡, 아티스트, 메모 검색"
              value={query} onChange={e => setQuery(e.target.value)} />}
          </header>
          {(folders.length > 0 || user) && (
            <div className={styles.folderBar}>
              <div className={styles.folderFilters} role="group" aria-label="폴더 선택">
                <button type="button" aria-pressed={activeFilter === ALL} onClick={() => setFolderFilter(ALL)}>전체</button>
                {folders.map(folder => (
                  <button key={folder.id} type="button" aria-pressed={activeFilter === folder.id}
                    onClick={() => setFolderFilter(folder.id)}>{folder.title}</button>
                ))}
                {folders.length > 0 && <button type="button" aria-pressed={activeFilter === UNFILED}
                  onClick={() => setFolderFilter(UNFILED)}>미분류</button>}
              </div>
              {user && <button type="button" className={styles.newFolder} disabled={!loaded}
                onClick={() => setFolderEditor({})}>＋ 폴더 추가</button>}
            </div>
          )}
          {(tracks.length > 0 || currentFolder) && (
            <div className={styles.folderToolbar}>
              <button type="button" className={styles.playFolder} aria-pressed={picking} disabled={!tracks.length}
                onClick={() => setPicking(value => !value)}>곡 선택</button>
              {picking && <button type="button" className={styles.playFolder} disabled={!pickedTracks.length}
                onClick={() => {
                  if (!pickedTracks.length) return;
                  choose(pickedTracks[0], true, true, ALL, pickedTracks.map(track => track.id));
                  setPicking(false);
                }}>선택한 {pickedTracks.length}곡 재생</button>}
              {picking && pickedTracks.length > 0 && <button type="button" className={styles.newFolder}
                onClick={() => setPickedIds([])}>선택 해제</button>}
              <button type="button" className={styles.playFolder} disabled={!tracks.length}
                onClick={() => choose(tracks[0], true, true, ALL)}><span aria-hidden="true">▶</span> 전체 이어듣기</button>
              {activeFilter !== ALL && <button type="button" className={styles.playFolder} disabled={!inFolder.length}
                onClick={() => choose(inFolder[0], true, true, activeFilter)}><span aria-hidden="true">▶</span> {currentFolder ? '폴더 이어듣기' : '미분류 이어듣기'}</button>}
              {currentFolder && canEdit(currentFolder) && <div className={styles.cardActions}>
                <button type="button" onClick={() => setFolderEditor({ folder: currentFolder })}>이름 변경</button>
                <button type="button" onClick={() => setDeleting(currentFolder)}>폴더 삭제</button>
              </div>}
            </div>
          )}
          <div ref={gallery} className={styles.galleryScroll} role="region" aria-label="곡 목록" tabIndex={0}>
            {visible.length > 0 ? (
              <ul className={styles.grid}>
                {visible.map(entry => {
                  const folder = folderOf(entry);
                  return (
                    <li key={entry.id} className={styles.card} data-selected={selected?.id === entry.id}>
                      {picking && <label className={styles.folderTag}>
                        <input type="checkbox" aria-label={entry.title + ' 선택'} checked={pickedIds.includes(entry.id)}
                          onChange={() => togglePick(entry.id)} /> 선택
                      </label>}
                      <button type="button" className={styles.choose} aria-current={selected?.id === entry.id ? 'true' : undefined}
                        title={picking ? '곡 선택 또는 해제' : '이 곡부터 이어듣기'}
                        onClick={() => picking ? togglePick(entry.id) : choose(entry, true, false, activeFilter)}>
                        <span className={styles.sleeve}>
                          <span className={styles.sleeveDisc} aria-hidden="true" />
                          <span className={styles.jacket}>
                            <RecordCover key={entry.imgId ?? entry.youtubeId} videoId={entry.youtubeId} imgId={entry.imgId} lazy />
                            <span className={styles.cardPlay} aria-hidden="true" />
                          </span>
                        </span>
                        <strong>{entry.title}</strong>
                        {entry.artist && <span className={styles.cardArtist}>{entry.artist}</span>}
                      </button>
                      <div className={styles.cardFooter}>
                        <time dateTime={entry.date}>{fmtDate(entry.date)}</time>
                        {entry.visibility === 'private' && <span className={styles.folderTag}>🔒 비공개</span>}
                        {activeFilter === ALL && folder && <button type="button" className={styles.folderTag}
                          onClick={() => setFolderFilter(folder.id)}>{folder.title}</button>}
                        {canEdit(entry) && (
                          <div className={styles.cardActions}>
                            <button type="button" aria-label={entry.title + ' 수정'} onClick={() => setEditor({ entry })}>수정</button>
                            <button type="button" aria-label={entry.title + ' 삭제'} onClick={() => setDeleting(entry)}>삭제</button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={styles.empty} role="status">
                {!loaded ? '보관함을 불러오는 중…' : search ? '검색과 일치하는 곡이 없어요.' : currentFolder ? '이 폴더에 담긴 곡이 없어요.' : '아직 모아둔 곡이 없어요.'}
              </div>
            )}
          </div>
        </section>
      </div>

      {editor && user && <RecordEditor entry={editor.entry} folders={folders} initialFolderId={currentFolder?.id}
        userId={user.id} onClose={() => setEditor(undefined)}
        onSave={entry => {
          const current = latestEntries.current;
          if (current.some(item => item.kind !== 'folder' && item.id !== entry.id && item.youtubeId === entry.youtubeId)) return false;
          if (editor.entry && !current.some(item => item.id === entry.id)) return false;
          if (entry.folderId && !current.some(item => item.kind === 'folder' && item.id === entry.folderId)) {
            entry = { ...entry, folderId: undefined };
          }
          setEntries(editor.entry ? current.map(item =>
            item.kind !== 'folder' && item.id === entry.id
              ? { ...entry, beat: item.youtubeId === entry.youtubeId ? item.beat : undefined }
              : item) : [...current, entry]);
          if (editor.entry?.youtubeId !== entry.youtubeId && selection?.id === entry.id) setSelection(undefined);
          return true;
        }} />}
      {folderEditor && user && <FolderEditor folder={folderEditor.folder} userId={user.id}
        onClose={() => setFolderEditor(undefined)} onSave={folder => {
          const current = latestEntries.current;
          if (current.some(item => item.kind === 'folder' && item.id !== folder.id
              && item.title.toLocaleLowerCase() === folder.title.toLocaleLowerCase())) return '같은 이름의 폴더가 있어요.';
          if (folderEditor.folder && !current.some(item => item.id === folder.id)) return '이 폴더는 이미 삭제됐어요.';
          setEntries(folderEditor.folder ? current.map(item => item.id === folder.id ? folder : item) : [...current, folder]);
          setFolderFilter(folder.id);
        }} />}
      <ConfirmModal open={!!deleting}
        title={deleting?.kind === 'folder' ? '이 폴더를 삭제할까요?' : '이 곡을 보관함에서 뺄까요?'}
        body={deleting?.kind === 'folder' ? '폴더에 담긴 곡은 미분류로 이동합니다.' : deleting?.title}
        onClose={() => setDeleting(undefined)} buttons={[
          { label: '취소', onClick: () => setDeleting(undefined) },
          { label: '삭제', kind: 'accent', onClick: () => {
            if (deleting && canEdit(deleting)) {
              setEntries(latestEntries.current.filter(item => item.id !== deleting.id));
              if (selection?.id === deleting.id) setSelection(undefined);
            }
            setDeleting(undefined);
          } },
        ]} />
    </section>
  );
}
