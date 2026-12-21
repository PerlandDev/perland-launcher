import { useEffect, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { GalleryImage } from '../../ipc/schema';
import { useBrowseImage } from '../../state/queries';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ChevronDown } from '../../ui/Icon';

/** Each thumbnail's size once drawn, by its url: the original has the same shape, so the viewer can be the original's
 *  size before the original arrives. */
const shapes = new Map<string, { w: number; h: number }>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function useShape(url: string) {
  return useSyncExternalStore(subscribe, () => shapes.get(url));
}
const remember = (url: string) => (event: SyntheticEvent<HTMLImageElement>) => {
  const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
  if (!w || !h || shapes.has(url)) return;
  shapes.set(url, { w, h });
  listeners.forEach((listener) => listener());
};

function Thumb({ url }: { url: string }) {
  const image = useBrowseImage(url, 'gallery');
  return image.data ? (
    <img src={image.data} alt="" className="gallery-thumb" draggable={false} onLoad={remember(url)} />
  ) : (
    <span className="gallery-thumb gallery-empty" />
  );
}

/** Asks for an original ahead, so the next turn shows it at once. */
function Ahead({ image }: { image: GalleryImage | undefined }) {
  useBrowseImage(image ? (image.full ?? image.url) : null, 'gallery');
  return null;
}

/** The viewer's picture: the original when the project has one, the thumbnail while it loads (or when it can't), so
 *  the viewer never shows a thumbnail blown up for good. It is drawn at its own size, scaled down to fit the window, never
 *  up. While the original loads, the thumbnail stands in its place: an empty picture of the same shape, ten times the
 *  thumbnail's size, takes the room the original will (`.gallery-sizer`), so the viewer doesn't open small and grow. */
function Full({ image, alt }: { image: GalleryImage; alt: string }) {
  const thumb = useBrowseImage(image.url, 'gallery');
  const full = useBrowseImage(image.full ?? image.url, 'gallery');
  const shape = useShape(image.url);
  const src = full.data ?? thumb.data;
  const standIn = !full.data && thumb.data && shape;
  // The frame: a recessed ground mat round the picture, ringed in the room's line, so it never floats on the panel.
  return (
    <span className="gallery-frame">
      {standIn ? (
        <span key={image.url} className="gallery-standin">
          <img
            src={`data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${shape.w * 10}' height='${shape.h * 10}'/>`)}`}
            alt=""
            className="gallery-full gallery-sizer"
            draggable={false}
          />
          <img src={thumb.data!} alt={alt} className="gallery-full" data-loading="" draggable={false} />
        </span>
      ) : src ? (
        <img key={image.url} src={src} alt={alt} className="gallery-full" data-loading={full.data ? undefined : ''} draggable={false} onLoad={remember(image.url)} />
      ) : (
        <span className="gallery-full gallery-empty" />
      )}
    </span>
  );
}

export function Gallery({ images }: { images: GalleryImage[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const count = images.length;
  const go = (to: number) => setOpen(Math.max(0, Math.min(count - 1, to)));
  // The arrow keys turn the pictures while the viewer is open, as the keys on either side do.
  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowLeft') setOpen((at) => (at === null ? at : Math.max(0, at - 1)));
      else if (event.key === 'ArrowRight') setOpen((at) => (at === null ? at : Math.min(count - 1, at + 1)));
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, count]);
  if (count === 0) return null;
  const name = (i: number) => images[i]?.title || t('project.galleryImage', { n: i + 1, total: count });
  const current = open === null ? null : images[open];
  return (
    <section aria-label={t('project.gallery')}>
      <ul className="gallery-strip">
        {images.map((image, i) => (
          <li key={image.url} className="flex-none">
            <button type="button" className="gallery-open" aria-label={name(i)} onClick={() => setOpen(i)}>
              <Thumb url={image.url} />
            </button>
          </li>
        ))}
      </ul>
      <Dialog
        open={current !== null && current !== undefined}
        onClose={() => setOpen(null)}
        title={open === null ? '' : name(open)}
        actions={
          <>
            {count > 1 && open !== null && (
              <p className="tabular mr-auto self-center text-sm text-ink-dim" aria-live="polite">
                {t('project.galleryImage', { n: open + 1, total: count })}
              </p>
            )}
            <Button onClick={() => setOpen(null)}>{t('common.close')}</Button>
          </>
        }
      >
        {current && open !== null && (
          <div className="gallery-stage">
            {count > 1 && (
              <Button
                size="icon"
                className="gallery-turn"
                aria-label={t('project.galleryPrevious')}
                aria-keyshortcuts="ArrowLeft"
                disabled={open === 0}
                onClick={() => go(open - 1)}
                icon={<ChevronDown className="rotate-90" />}
              />
            )}
            <Full image={current} alt={name(open)} />
            <Ahead image={images[open - 1]} />
            <Ahead image={images[open + 1]} />
            {count > 1 && (
              <Button
                size="icon"
                className="gallery-turn"
                aria-label={t('project.galleryNext')}
                aria-keyshortcuts="ArrowRight"
                disabled={open === count - 1}
                onClick={() => go(open + 1)}
                icon={<ChevronDown className="-rotate-90" />}
              />
            )}
          </div>
        )}
      </Dialog>
    </section>
  );
}
