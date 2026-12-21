import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react';
import type { Rect } from './edgeSlices';

/** Home's picture as Home draws it: its source, its natural size, and its box in the window. */
export interface HomeArt {
  src: string;
  drawn: Rect;
  natural: { width: number; height: number };
}

let current: HomeArt | null = null;
const listeners = new Set<() => void>();

const same = (a: HomeArt | null, b: HomeArt | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.src === b.src &&
    a.natural.width === b.natural.width &&
    a.natural.height === b.natural.height &&
    (['left', 'top', 'width', 'height'] as const).every((k) => Math.abs(a.drawn[k] - b.drawn[k]) < 0.5));

/** What Home says about its picture; null while Home, or its picture, is not on screen. */
export function setHomeArt(next: HomeArt | null) {
  if (same(current, next)) return;
  current = next;
  for (const listener of listeners) listener();
}

export function useHomeArt(): HomeArt | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}

/** Where `img` draws its picture in the window: a chosen zoom's own box, or a cover's box from its object-position. */
export function drawnBox(img: HTMLImageElement, positionOf: (img: HTMLImageElement) => string = (el) => getComputedStyle(el).objectPosition): Rect | null {
  const { naturalWidth: nw, naturalHeight: nh } = img;
  if (!nw || !nh) return null;
  const box = img.getBoundingClientRect();
  if (img.hasAttribute('data-zoomed')) return { left: box.left, top: box.top, width: box.width, height: box.height };
  const scale = Math.max(box.width / nw, box.height / nh);
  const width = nw * scale;
  const height = nh * scale;
  const [x = 50, y = 100] = positionOf(img)
    .split(' ')
    .map((part) => parseFloat(part));
  return { left: box.left + ((box.width - width) * x) / 100, top: box.top + ((box.height - height) * y) / 100, width, height };
}

/** Home tells Glass where its picture is (`section`, Home's own box), again whenever it moves, resizes or changes. */
export function useReportHomeArt(section: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    const el = section.current;
    if (!active || !el) return;
    const measure = () => {
      const img = el.querySelector<HTMLImageElement>(':scope > .marquee img.marquee-banner');
      const drawn = img ? drawnBox(img) : null;
      setHomeArt(img && drawn ? { src: img.currentSrc || img.src, drawn, natural: { width: img.naturalWidth, height: img.naturalHeight } } : null);
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    // The picture loads, changes, or is framed anew (Change image): its element or its style changes.
    const changed = new MutationObserver(measure);
    changed.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style', 'data-zoomed'] });
    el.addEventListener('load', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      resized.disconnect();
      changed.disconnect();
      el.removeEventListener('load', measure, true);
      window.removeEventListener('resize', measure);
      setHomeArt(null);
    };
  }, [section, active]);
}
