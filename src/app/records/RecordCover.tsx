import { useState } from 'react';
import { useBlobUrl } from '@/lib/blobStore';
import styles from './records.module.css';

export function RecordCover({ videoId, imgId, lazy = false }: {
  videoId?: string; imgId?: string; lazy?: boolean;
}) {
  const custom = useBlobUrl(imgId);
  const thumbnail = videoId ? 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg' : undefined;
  const source = custom || thumbnail;
  const [failed, setFailed] = useState<string[]>([]);
  const image = [source, thumbnail].find(url => url && !failed.includes(url));

  return (
    <span className={styles.coverArt} aria-hidden="true">
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={image} src={image} alt="" draggable={false} loading={lazy ? 'lazy' : undefined}
          onError={() => setFailed(urls => [...urls, image])} />
      )}
    </span>
  );
}
