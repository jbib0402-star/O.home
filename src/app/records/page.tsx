'use client';

import { useDeferredValue, useRef, useState } from 'react';
import { ConfirmModal } from '@/components/ui/Modal';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';
import { useAuth } from '@/lib/auth';
import { fmtDate, useLocalList } from '@/lib/postStore';
import { RecordEditor } from './RecordEditor';
import { RecordCover } from './RecordCover';
import { RecordDeck } from './RecordDeck';
import type { RecordEntry } from './recordEntry';
import styles from './records.module.css';

const EMPTY_RECORDS: RecordEntry[] = [];

export default function RecordsPage() {
  const { user, isAdmin } = useAuth();
  const [entries, setEntries, loaded] = useLocalList('ohome.records.v1', EMPTY_RECORDS);
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query).trim().toLocaleLowerCase();
  const [selection, setSelection] = useState<{ id: string; request: number }>();
  const [editor, setEditor] = useState<{ entry?: RecordEntry }>();
  const [deleting, setDeleting] = useState<RecordEntry>();
  const deck = useRef<HTMLDivElement>(null);
  const latestEntries = useRef(entries);
  latestEntries.current = entries;

  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  const selected = sorted.find(entry => entry.id === selection?.id) ?? sorted[0];
  const visible = sorted.filter(entry =>
    [entry.title, entry.artist, entry.note].some(text => text.toLocaleLowerCase().includes(search)));
  const canEdit = (entry: RecordEntry) => !!user && (isAdmin || entry.authorId === user.id);

  const choose = (entry: RecordEntry, reveal = false) => {
    setSelection(value => ({ id: entry.id, request: (value?.request ?? 0) + 1 }));
    if (reveal) deck.current?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  const move = (direction: number) => {
    const index = sorted.findIndex(entry => entry.id === selected?.id);
    const next = sorted[index + direction];
    if (next) choose(next);
  };

  return (
    <section className={'page ' + styles.page}>
      <header className={'page-head ' + styles.header}>
        <div>
          <PageTitle>레코드 보관함</PageTitle>
          <EditableDesc k="records-desc" def="다시 꺼내 듣고 싶은 노래들" />
        </div>
        {user && <button type="button" className={'btn ' + styles.add} onClick={() => setEditor({})} disabled={!loaded}>
          <span aria-hidden="true">＋</span> 곡 추가
        </button>}
      </header>

      <div ref={deck} className={styles.deckAnchor} data-record-deck>
        <RecordDeck key={selected ? selected.id + ':' + selected.youtubeId : 'empty'} entry={selected}
          request={selection?.id === selected?.id ? selection?.request ?? 0 : 0}
          hasPrevious={!!selected && sorted[0]?.id !== selected.id}
          hasNext={!!selected && sorted.at(-1)?.id !== selected.id}
          onPrevious={() => move(-1)} onNext={() => move(1)} />
      </div>

      <section className={styles.collection} aria-labelledby="record-collection-heading">
        <header className={styles.collectionHead}>
          <div className={styles.collectionTitle}>
            <h2 id="record-collection-heading">모아둔 곡</h2>
            {loaded && <span>{entries.length}곡</span>}
          </div>
          {entries.length > 0 && <input className={styles.search} type="search"
            aria-label="모아둔 곡 검색" placeholder="곡, 아티스트, 메모 검색"
            value={query} onChange={e => setQuery(e.target.value)} />}
        </header>
        {visible.length > 0 ? (
          <ul className={styles.grid}>
            {visible.map(entry => (
              <li key={entry.id} className={styles.card} data-selected={selected?.id === entry.id}>
                <button type="button" className={styles.choose} aria-current={selected?.id === entry.id ? 'true' : undefined}
                  onClick={() => choose(entry, true)}>
                  <span className={styles.sleeve}>
                    <span className={styles.sleeveDisc} aria-hidden="true" />
                    <span className={styles.jacket}>
                      <RecordCover key={entry.imgId ?? entry.youtubeId} videoId={entry.youtubeId} imgId={entry.imgId} lazy />
                      <span className={styles.cardPlay} aria-hidden="true">▶</span>
                    </span>
                  </span>
                  <strong>{entry.title}</strong>
                  {entry.artist && <span className={styles.cardArtist}>{entry.artist}</span>}
                </button>
                <div className={styles.cardFooter}>
                  <time dateTime={entry.date}>{fmtDate(entry.date)}</time>
                  {canEdit(entry) && (
                    <div className={styles.cardActions}>
                      <button type="button" aria-label={entry.title + ' 수정'} onClick={() => setEditor({ entry })}>수정</button>
                      <button type="button" aria-label={entry.title + ' 삭제'} onClick={() => setDeleting(entry)}>삭제</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.empty} role="status">
            {!loaded ? '보관함을 불러오는 중…' : search ? '검색과 일치하는 곡이 없어요.' : '아직 모아둔 곡이 없어요.'}
          </div>
        )}
      </section>

      {editor && user && <RecordEditor entry={editor.entry} userId={user.id} onClose={() => setEditor(undefined)}
        onSave={entry => {
          const current = latestEntries.current;
          if (current.some(item => item.id !== entry.id && item.youtubeId === entry.youtubeId)) return false;
          if (editor.entry && !current.some(item => item.id === entry.id)) return false;
          setEntries(editor.entry ? current.map(item => item.id === entry.id ? entry : item) : [...current, entry]);
          if (editor.entry?.youtubeId !== entry.youtubeId && selection?.id === entry.id) setSelection(undefined);
          return true;
        }} />}
      <ConfirmModal open={!!deleting} title="이 곡을 보관함에서 뺄까요?" body={deleting?.title}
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
