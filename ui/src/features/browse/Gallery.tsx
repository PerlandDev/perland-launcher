import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GalleryImage } from '../../ipc/schema';
import { useBrowseImage } from '../../state/queries';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ChevronDown } from '../../ui/Icon';

function Thumb({ url }: { url: string }) {
  const image = useBrowseImage(url, 'gallery');
  return image.data ? <img src={image.data} alt="" className="gallery-thumb" draggable={false} /> : <span className="gallery-thumb gallery-empty" />;
}

/** The viewer's picture: the original when the project has one, the thumbnail while it loads (or when it can't), so
 *  the viewer never shows a thumbnail blown up. It is drawn at its own size, scaled down to fit the window, never up. */
function Full({ image, alt }: { image: GalleryImage; alt: string }) {
  const thumb = useBrowseImage(image.url, 'gallery');
  const full = useBrowseImage(image.full ?? image.url, 'gallery');
  const src = full.data ?? thumb.data;
  // The frame: a recessed ground mat round the picture, ringed in the room's line, so it never floats on the panel.
  return (
    <span className="gallery-frame">
      {src ? (
        <img key={image.url} src={src} alt={alt} className="gallery-full" data-loading={full.data ? undefined : ''} draggable={false} />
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
