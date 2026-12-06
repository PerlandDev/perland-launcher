import { useLayoutEffect, useState, type RefObject } from 'react';
import type { RailRoom } from '../instances/railPlan';

/** The rail's sizes in pixels, read from the page. */
export interface RailMeasure {
  /** Height the list's cabinets have, once everything else in the rail took its own. */
  space: number;
  /** One cabinet's height. */
  cabinet: number;
  /** Between two cabinets. */
  gap: number;
  /** What capping adds under and over the list: the All instances key with its margin and the rail's gap, and the seam
   *  over the recent ones. */
  capCost: number;
}

/** How many cabinets fit in `space`: n cabinets take n heights and n - 1 gaps. */
const fit = (space: number, cabinet: number, gap: number) => Math.max(0, Math.floor((space + gap) / (cabinet + gap)));

/** The room the rail plan works with. Pure. */
export function roomFor({ space, cabinet, gap, capCost }: RailMeasure): RailRoom {
  return { all: fit(space, cabinet, gap), capped: fit(space - capCost, cabinet, gap) };
}

const px = (value: string) => parseFloat(value) || 0;

/** Reads the rail as it stands: the nav's inner height, less every other part of the rail in the flow (the keys, the
 *  finder) and the gaps between them, less what the list's own box takes. The All instances key and the "no match" line
 *  are left out, so the answer never depends on whether the rail is capped. Null until the rail has a height. */
export function measureRail(nav: HTMLElement, list: HTMLElement, wide: boolean): RailMeasure | null {
  const style = getComputedStyle(nav);
  const inner = nav.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
  if (inner <= 0) return null;
  const rem = px(getComputedStyle(document.documentElement).fontSize) || 16;
  const navGap = px(style.rowGap);
  let others = 0;
  let count = 0;
  for (const child of Array.from(nav.children) as HTMLElement[]) {
    if (child === list || child.classList.contains('rail-all') || child.classList.contains('rail-none')) continue;
    const childStyle = getComputedStyle(child);
    if (childStyle.position === 'absolute' || childStyle.position === 'fixed' || childStyle.display === 'none') continue;
    others += child.offsetHeight + px(childStyle.marginTop) + px(childStyle.marginBottom);
    count += 1;
  }
  const listStyle = getComputedStyle(list);
  const box = px(listStyle.marginTop) + px(listStyle.marginBottom) + px(listStyle.paddingTop) + px(listStyle.paddingBottom);
  const first = list.querySelector<HTMLElement>(':scope > li:not([data-recent-head])');
  const cabinet = first?.offsetHeight || (wide ? 3 : 3.5) * rem;
  // Read off the key when it is there; else its size from the stylesheet (3.5rem compact, 3rem wide, 0.5rem margin).
  const key = nav.querySelector<HTMLElement>(':scope > .rail-all');
  const keyHeight = key ? key.offsetHeight + px(getComputedStyle(key).marginTop) : (wide ? 3.5 : 4) * rem;
  const seam = (wide ? 1.5 : 0.875) * rem;
  return {
    space: inner - others - count * navGap - box,
    cabinet,
    gap: px(listStyle.rowGap),
    capCost: keyHeight + navGap + seam,
  };
}

/** The rail's room, measured again whenever the rail changes size or `deps` change (the cabinets drawn, wide or not, the
 *  finder). Null where nothing has a height, such as a test page: the rail then shows every instance. */
export function useRailRoom(navRef: RefObject<HTMLElement | null>, listRef: RefObject<HTMLElement | null>, wide: boolean, deps: unknown[]): RailRoom | null {
  const [room, setRoom] = useState<RailRoom | null>(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    const update = () => {
      const measure = measureRail(nav, list, wide);
      const next = measure ? roomFor(measure) : null;
      setRoom((prev) => (prev?.all === next?.all && prev?.capped === next?.capped ? prev : next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navRef, listRef, wide, ...deps]);
  return room;
}
