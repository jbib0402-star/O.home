import { useState } from 'react';
import { KInput } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { newId } from '@/lib/postStore';
import type { RecordFolder } from './recordEntry';
import styles from './records.module.css';

export function FolderEditor({ folder, userId, onClose, onSave }: {
  folder?: RecordFolder; userId: string; onClose: () => void; onSave: (folder: RecordFolder) => string | undefined;
}) {
  const [title, setTitle] = useState(folder?.title ?? '');
  const [error, setError] = useState('');

  return (
    <Modal open small title={folder ? '폴더 이름 변경' : '폴더 추가'} onClose={onClose}
      actions={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
        <button type="submit" form="record-folder-form" className="btn btn-dark" disabled={!title.trim()}>저장</button>
      </>}>
      <form id="record-folder-form" className={styles.editorFields} onSubmit={event => {
        event.preventDefault();
        const name = title.trim();
        if (!name) return;
        const message = onSave(folder ? { ...folder, title: name } : {
          kind: 'folder', id: newId(), title: name, artist: '', note: '',
          authorId: userId, date: new Date().toISOString(),
        });
        if (message) setError(message);
        else onClose();
      }}>
        <label className={styles.folderLabel}>폴더 이름
          <KInput autoFocus required maxLength={45} value={title} onChange={event => {
            setTitle(event.target.value);
            setError('');
          }} />
        </label>
        {error && <p className={styles.formMessage} role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
