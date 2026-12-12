import { useEffect, useRef, useState } from 'react';
import { KInput, KTextarea } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { putBlob } from '@/lib/blobStore';
import { newId } from '@/lib/postStore';
import { youtubeVideoId } from '@/lib/youtube';
import { RecordCover } from './RecordCover';
import type { RecordEntry, RecordFolder } from './recordEntry';
import styles from './records.module.css';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function RecordEditor({ entry, folders, initialFolderId, userId, onClose, onSave }: {
  entry?: RecordEntry; folders: RecordFolder[]; initialFolderId?: string; userId: string; onClose: () => void; onSave: (record: RecordEntry) => boolean;
}) {
  const [url, setUrl] = useState(entry ? 'https://youtu.be/' + entry.youtubeId : '');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [artist, setArtist] = useState(entry?.artist ?? '');
  const [folderId, setFolderId] = useState(entry ? entry.folderId ?? '' : initialFolderId ?? '');
  const selectedFolder = folders.find(folder => folder.id === folderId);
  const [note, setNote] = useState(entry?.note ?? '');
  const [visibility, setVisibility] = useState(entry?.visibility ?? 'public');
  const [imgId, setImgId] = useState(entry?.imgId);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const lookup = useRef<AbortController | null>(null);
  const youtubeId = youtubeVideoId(url);

  useEffect(() => () => lookup.current?.abort(), []);
  useEffect(() => {
    if (!file) { setPreview(undefined); return; }
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const fetchMeta = async () => {
    if (!youtubeId || lookup.current) return;
    const pending = new AbortController();
    lookup.current = pending;
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/youtube-meta?id=' + youtubeId, { signal: pending.signal });
      if (!response.ok) throw new Error();
      const meta = await response.json() as { title: string; author: string };
      if (pending.signal.aborted) return;
      setTitle(value => value.trim() ? value : meta.title);
      setArtist(value => value.trim() ? value : meta.author);
    } catch {
      if (!pending.signal.aborted) setMessage('곡 정보를 가져오지 못했어요. 제목을 직접 적어 주세요.');
    } finally {
      if (lookup.current === pending) { lookup.current = null; setLoading(false); }
    }
  };

  const save = async () => {
    if (saving) return;
    if (!youtubeId || !title.trim()) {
      setMessage('유튜브 링크와 곡 제목을 입력해 주세요.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const cover = file ? await putBlob(file) : imgId;
      const ok = onSave({
        id: entry?.id ?? newId(), authorId: entry?.authorId ?? userId,
        date: entry?.date ?? new Date().toISOString(), youtubeId,
        title: title.trim(), artist: artist.trim(), note: note.trim(), imgId: cover, folderId: selectedFolder?.id, visibility,
      });
      if (ok) onClose();
      else setMessage('이미 보관함에 있는 링크이거나 수정할 곡이 삭제됐어요.');
    } catch {
      setMessage('커버를 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open small title={entry ? '곡 수정' : '곡 추가'} onClose={() => { if (!saving) onClose(); }}
      actions={<>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>취소</button>
        <button type="submit" form="record-entry-form" className="btn btn-dark" disabled={saving}>{saving ? '저장 중…' : '저장'}</button>
      </>}>
      <form id="record-entry-form" className={styles.editor} onSubmit={e => { e.preventDefault(); void save(); }}>
        <fieldset disabled={saving} className={styles.editorFields}>
          <label htmlFor="record-video-link">유튜브 링크</label>
          <div className={styles.linkField}>
            <KInput id="record-video-link" autoFocus required value={url} placeholder="https://youtu.be/…"
              onChange={e => {
                lookup.current?.abort();
                lookup.current = null;
                setLoading(false);
                setUrl(e.target.value);
                setMessage('');
              }} />
            <button type="button" className="btn btn-ghost" disabled={!youtubeId || loading} onClick={fetchMeta}>
              {loading ? '불러오는 중…' : '곡 정보 가져오기'}
            </button>
          </div>
          <label>곡 제목<KInput required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label>아티스트<KInput maxLength={120} value={artist} onChange={e => setArtist(e.target.value)} /></label>
          <label>한 줄 메모<KTextarea rows={2} maxLength={300} value={note}
            placeholder="이 곡을 모아두고 싶은 이유" onChange={e => setNote(e.target.value)} /></label>
          <label>공개 범위
            <select value={visibility} onChange={e => setVisibility(e.target.value === 'private' ? 'private' : 'public')}>
              <option value="public">전체 공개</option>
              <option value="private">비공개 (작성자·관리자만)</option>
            </select>
          </label>
          {folders.length > 0 && (
            <label>폴더
              <select value={selectedFolder?.id ?? ''} onChange={e => setFolderId(e.target.value)}>
                <option value="">미분류</option>
                {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.title}</option>)}
              </select>
            </label>
          )}
          <div className={styles.coverField}>
            <div className={styles.coverPreview}>
              {file && preview
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={preview} alt="" />
                : <RecordCover key={(imgId ?? '') + (youtubeId ?? '')} videoId={youtubeId ?? undefined} imgId={imgId} />}
            </div>
            <div>
              <label>커버 이미지 (선택)<input type="file" accept={IMAGE_TYPES.join(',')}
                onChange={e => {
                  const next = e.target.files?.[0];
                  e.target.value = '';
                  if (!next) return;
                  if (!IMAGE_TYPES.includes(next.type) || next.size > 10 * 1024 * 1024) {
                    setMessage('10MB 이하의 JPG, PNG, WebP 또는 GIF를 골라 주세요.');
                    return;
                  }
                  setMessage('');
                  setFile(next);
                }} /></label>
              {(file || imgId) && <button type="button" className="btn btn-ghost"
                onClick={() => { setFile(undefined); setImgId(undefined); }}>영상 썸네일 사용</button>}
            </div>
          </div>
          {message && <p className={styles.formMessage} role="status">{message}</p>}
        </fieldset>
      </form>
    </Modal>
  );
}
