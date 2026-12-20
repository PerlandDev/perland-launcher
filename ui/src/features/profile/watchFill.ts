/**
 * When a card that fills its row (the Profile's medals) must fill again: when it or its column changes size, and when
 * the grid around it changes what it lists (a page of accounts turned). A filled card holds its row at its own height,
 * so a shorter column beside it changes no size and only shows as a change of rows. The card's own rows being shown or
 * hidden is an attribute change, never a change of rows, so filling never sets itself off. Returns how to stop.
 */
export function watchFill(card: HTMLElement, fill: () => void): () => void {
  const resize = new ResizeObserver(() => fill());
  resize.observe(card);
  if (card.parentElement) resize.observe(card.parentElement);
  const grid = card.closest('.profile-grid');
  const rows = new MutationObserver(() => fill());
  if (grid) rows.observe(grid, { childList: true, subtree: true });
  return () => {
    resize.disconnect();
    rows.disconnect();
  };
}
