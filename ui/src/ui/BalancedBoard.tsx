import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { balance } from './balance';

/** The board's grid rows, and the room under each card (app.css, `.settings-board[data-balanced]`). */
const UNIT = 4;
const GAP = 24;

/** A card's own height, however tall its grid area is: down to the end of its last part, plus its bottom padding. It
 *  doesn't change when the card is stretched, so stretching never feeds back into the layout. */
function contentHeight(card: HTMLElement): number {
  const last = card.lastElementChild as HTMLElement | null;
  const bottom = last ? last.offsetTop + last.offsetHeight : 0;
  return bottom + parseFloat(getComputedStyle(card).paddingBottom || '0');
}

/**
 * Settings' cards in one column, or, once the page is wide enough for two (app.css), in two columns balanced by the
 * cards' real heights: each card goes where the column is shorter so far, keeping their order, and the shorter
 * column's last card stretches to where the other ends, so the board ends square with any instance, language or
 * window. A card with `data-column="1"` or `"2"` always stays in that column (balance's pins). It lays out again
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
      const columns = getComputedStyle(root).gridTemplateColumns.split(' ').filter(Boolean).length;
      if (columns < 2) {
        if (shown) for (const card of cards) card.style.gridArea = '';
        shown = '';
        return;
      }
      const pins = cards.map((card) => (card.dataset.column === '1' ? 1 : card.dataset.column === '2' ? 2 : null));
      const { cards: placed } = balance(cards.map(contentHeight), { unit: UNIT, gap: GAP, pins });
      const next = placed.map((p) => `${p.start} / ${p.column} / span ${p.span} / auto`).join('|');
      if (next === shown) return;
      shown = next;
      placed.forEach((p, i) => (cards[i]!.style.gridArea = `${p.start} / ${p.column} / span ${p.span} / span 1`));
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(root);
    const watch = () => {
      for (const card of root.children) {
        observer.observe(card);
        for (const part of card.children) observer.observe(part);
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
