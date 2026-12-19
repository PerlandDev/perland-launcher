import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { balance, twoColumns } from './balance';

/** The board's grid rows, and the room under each card (app.css, `.settings-board[data-balanced]`). */
const UNIT = 4;
const GAP = 24;
/** The one-column board's width, in rem (app.css, `.settings-board`). */
const ONE_COLUMN = 51;

/** A card's own height, however tall its grid area is: down to the end of its last part, plus its bottom padding. It
 *  doesn't change when the card is stretched, so stretching never feeds back into the layout. */
function contentHeight(card: HTMLElement): number {
  const last = card.lastElementChild as HTMLElement | null;
  const bottom = last ? last.offsetTop + last.offsetHeight : 0;
  return bottom + parseFloat(getComputedStyle(card).paddingBottom || '0');
}

/** How wide a card must be for its widest row of keys (`.seg-line`) to stay on one line, its padding included, leaving
 *  out rows marked `data-stackable` and rows wider than `widest` (the one-column card). */
function lineWidth(row: HTMLElement): number {
  const keys = [...row.children] as HTMLElement[];
  const gap = parseFloat(getComputedStyle(row).columnGap || '0') || 0;
  return keys.reduce((sum, key) => sum + key.getBoundingClientRect().width, 0) + gap * Math.max(0, keys.length - 1);
}

function rowNeed(card: HTMLElement, widest: number): number {
  const style = getComputedStyle(card);
  const padding = parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
  let need = 0;
  for (const row of card.querySelectorAll<HTMLElement>('.seg-line')) {
    const width = Math.ceil(lineWidth(row) + padding);
    // A row that may stand its keys one under the other (long, descriptive names) never holds the board back, nor does
    // one that wouldn't fit even the one-column card: it stands them so anyway.
    if (row.dataset.stackable === undefined && width <= widest) need = Math.max(need, width);
  }
  return need;
}

/**
 * Settings' cards in one column, or, once the page is wide enough for two (app.css), in two columns balanced by the
 * cards' real heights: each card goes where the column is shorter so far, keeping their order, and the shorter
 * column's last card stretches to where the other ends, so the board ends square with any instance, language or
 * window. Two columns come only once the board is 60rem wide and every card's widest row of keys (`.seg-line`) fits
 * in half of it, so a row of keys never breaks in two; below that the cards stack in one column. A card with `data-column="1"` or `"2"` always stays in that column (balance's pins). It lays out again
 * whenever a card or the board changes size.
 */
export function BalancedBoard({ children }: { children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = board.current;
    if (!root) return;
    let shown = '';
    const layout = () => {
      const cards = [...root.children] as HTMLElement[];
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize || '16') || 16;
      const room = root.parentElement?.clientWidth ?? root.clientWidth;
      const single = Math.min(room, ONE_COLUMN * rem);
      const two = twoColumns(room, { gap: GAP, needs: cards.map((card) => rowNeed(card, single)), min: 60 * rem });
      if (root.dataset.columns !== (two ? '2' : '1')) root.dataset.columns = two ? '2' : '1';
      // A row of keys too wide for its card even in one column (the narrowest window, a long language) stands its keys
      // one under the other instead of breaking the row in two.
      const stack = () => {
        for (const row of root.querySelectorAll<HTMLElement>('.seg-line')) {
          const tall = lineWidth(row) > row.clientWidth + 0.5;
          if ((row.dataset.stack !== undefined) !== tall) {
            if (tall) row.dataset.stack = '';
            else delete row.dataset.stack;
          }
        }
      };
      if (!two) {
        if (shown) for (const card of cards) card.style.gridArea = '';
        shown = '';
        stack();
        return;
      }
      const pins = cards.map((card) => (card.dataset.column === '1' ? 1 : card.dataset.column === '2' ? 2 : null));
      const { cards: placed } = balance(cards.map(contentHeight), { unit: UNIT, gap: GAP, pins });
      stack();
      const next = placed.map((p) => `${p.start} / ${p.column} / span ${p.span} / auto`).join('|');
      if (next === shown) return;
      shown = next;
      placed.forEach((p, i) => (cards[i]!.style.gridArea = `${p.start} / ${p.column} / span ${p.span} / span 1`));
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(root);
    if (root.parentElement) observer.observe(root.parentElement);
    const watch = () => {
      for (const card of root.children) {
        observer.observe(card);
        for (const part of card.children) observer.observe(part);
        // A key that grows (another language) can make a row too wide for half the board.
        for (const key of card.querySelectorAll('.seg-line > *')) observer.observe(key);
      }
    };
    watch();
    // Cards come and go (a server linked, a Java warning): watch the new ones too.
    const changes = new MutationObserver(() => {
      watch();
      layout();
    });
    changes.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, []);
  return (
    <div ref={board} className="settings-board" data-balanced>
      {children}
    </div>
  );
}
