import { useEffect, useState } from 'react';
import { getImageProps } from 'next/image';
import { getBlob } from '@/lib/blobStore';

const palettes = new Map<string, string>();

function coverColor(source: string, signal: AbortSignal): Promise<string | undefined> {
  if (palettes.has(source)) return Promise.resolve(palettes.get(source));
  return new Promise(resolve => {
    const image = new Image();
    const finish = (color?: string) => {
      signal.removeEventListener('abort', abort);
      image.onload = image.onerror = null;
      resolve(color);
    };
    const abort = () => finish();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 24;
      const context = canvas.getContext('2d');
      if (!context) { finish(); return; }
      // The cover uses object-fit: cover. Sample the same central square.
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      try {
        context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 24, 24);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        const bins = new Map<number, { weight: number; r: number; g: number; b: number }>();
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b, alpha] = pixels.subarray(i, i + 4);
          const high = Math.max(r, g, b);
          const low = Math.min(r, g, b);
          if (alpha < 160 || high < 55 || low > 230) continue;
          const weight = 1 + (high - low) / 32;
          const bucket = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
          const bin = bins.get(bucket) ?? { weight: 0, r: 0, g: 0, b: 0 };
          bin.weight += weight;
          bin.r += r * weight;
          bin.g += g * weight;
          bin.b += b * weight;
          bins.set(bucket, bin);
        }
        const strongest = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
        if (!strongest) { finish(); return; }
        const color = 'rgb(' + [strongest.r, strongest.g, strongest.b]
          .map(value => Math.round(value / strongest.weight)).join(' ') + ')';
        palettes.set(source, color);
        finish(color);
      } catch {
        finish();
      }
    };
    image.onerror = () => finish();
    image.src = source;
  });
}

export function useRecordAccent(videoId?: string, coverId?: string) {
  const [sample, setSample] = useState<{ key: string; color: string }>();
  const key = (videoId ?? '') + ':' + (coverId ?? '');
  useEffect(() => {
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) return;
    const controller = new AbortController();
    const sampleCover = async () => {
      let color = coverId ? palettes.get(coverId) : undefined;
      if (coverId && !color) {
        if (/^(https?:|data:)/.test(coverId)) {
          color = await coverColor(coverId, controller.signal);
        } else {
          const blob = await getBlob(coverId).catch(() => null);
          if (blob && !controller.signal.aborted) {
            const local = URL.createObjectURL(blob);
            color = await coverColor(local, controller.signal);
            palettes.delete(local);
            URL.revokeObjectURL(local);
            if (color) palettes.set(coverId, color);
          }
        }
      }
      if (!color && !controller.signal.aborted) {
        const { props } = getImageProps({
          src: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
          width: 32, height: 18, alt: '',
        });
        color = await coverColor(props.src, controller.signal);
      }
      if (color && !controller.signal.aborted) setSample({ key, color });
    };
    void sampleCover();
    return () => controller.abort();
  }, [coverId, key, videoId]);

  if (!videoId) return undefined;
  if (sample?.key === key) return sample.color;
  const hash = [...videoId].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 0);
  return 'hsl(' + (hash % 360) + ' 51% 59%)';
}
