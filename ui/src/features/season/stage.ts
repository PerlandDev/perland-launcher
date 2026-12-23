/** Where the season may be drawn: read from the page, since what covers Home's art changes with the window's size, the
 *  language and what is open. */
export interface Stage {
  /** The screen inside its frame line; null before there is one. */
  frame: DOMRect | null;
  /** The boxes nothing may be drawn over. */
  holes: DOMRect[];
  /** Whether the sky is on: Home's art, with no game getting ready or running. A dialog lies over it, so it goes on behind. */
  sky: boolean;
}

/** The frame line `main` draws round the screen (its molding), which nothing may cross. */
const FRAME_LEFT = 6;
const FRAME_TOP = 5;
/** The room kept round words that sit straight on the art. */
const TEXT_ROOM = 12;
/** What always stands on a box of its own. */
const SURFACES = 'button, a, input, select, textarea, [role="status"], [role="alert"], [role="dialog"], [role="menu"], [role="tooltip"], .activity-drawer';

function paints(el: Element): boolean {
  const { backgroundColor, backgroundImage } = getComputedStyle(el);
  if (backgroundImage && backgroundImage !== 'none') return true;
  if (!backgroundColor || backgroundColor === 'transparent') return false;
  const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(backgroundColor)?.[1];
  return alpha === undefined || Number(alpha) > 0.2;
}

/** Reads the stage. Off Home only the frame is needed, for the garland. */
export function readStage(home: boolean): Stage {
  const main = document.querySelector('main');
  if (!main) return { frame: null, holes: [], sky: false };
  const box = main.getBoundingClientRect();
  const frame = new DOMRect(box.x + FRAME_LEFT, box.y + FRAME_TOP, Math.max(0, box.width - FRAME_LEFT), Math.max(0, box.height - FRAME_TOP));
  // Home's own art, dimmed: a game has the screen. A dialog over Glass carries a dimmed copy, which doesn't count.
  const sky = home && !Array.from(main.querySelectorAll('.marquee[data-dimmed]')).some((art) => !art.closest('dialog'));
  if (!sky) return { frame, holes: [], sky };

  const holes: DOMRect[] = [];
  const seen = new Set<Element>();
  const add = (r: DOMRect, room = 0) => {
    if (r.width > 1 && r.height > 1) holes.push(new DOMRect(r.x - room, r.y - room, r.width + room * 2, r.height + room * 2));
  };
  /** The nearest box round `start` that paints a ground and is not the screen itself. */
  const boxOf = (start: Element): Element | null => {
    for (let el: Element | null = start; el && el !== main; el = el.parentElement) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height > box.width * box.height * 0.5) return null;
      if (paints(el)) return el;
    }
    return null;
  };
  const cover = (el: Element) => {
    if (seen.has(el)) return;
    seen.add(el);
    add(el.getBoundingClientRect());
  };
  main.querySelectorAll(SURFACES).forEach((el) => cover(boxOf(el) ?? el));
  const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let node = words.nextNode(); node; node = words.nextNode()) {
    if (!node.textContent?.trim() || !node.parentElement) continue;
    const ground = boxOf(node.parentElement);
    if (ground) {
      cover(ground);
      continue;
    }
    // Home's name and the line under it sit straight on the art: each line is kept clear by itself.
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects?.() ?? [])) add(r, TEXT_ROOM);
  }
  return { frame, holes, sky };
}

/** How much of a small thing shows at a point: 0 on a hole or against it, 1 in the open, two steps between, so snow and
 *  leaves thin out before they reach a box. */
export function clearance(holes: readonly DOMRect[], x: number, y: number): number {
  let near = Infinity;
  for (const r of holes) near = Math.min(near, Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom, 0));
  return near < 8 ? 0 : near < 16 ? 0.35 : near < 26 ? 0.7 : 1;
}

/** How bright the top half of Home's picture is, 0 (black) to 1 (white). Null without a picture (the generated hills
 *  are dark in every room) or when it can't be read. */
export function readBrightness(): number | null {
  const picture = document.querySelector<HTMLImageElement>('main .marquee-banner');
  if (!picture?.naturalWidth || !picture.naturalHeight) return null;
  try {
    const probe = document.createElement('canvas');
    probe.width = 16;
    probe.height = 9;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(picture, 0, 0, picture.naturalWidth, picture.naturalHeight / 2, 0, 0, 16, 9);
    const { data } = ctx.getImageData(0, 0, 16, 9);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
    return sum / 255 / (data.length / 4);
  } catch {
    return null;
  }
}
