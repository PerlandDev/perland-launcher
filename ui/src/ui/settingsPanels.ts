/** The event a settings page's tabs listen for to open the part holding its target. */
export const OPEN_PANEL = 'settings-open';

/** Opens the part that holds `el`, at once, so whatever wants to show it (Go to, a refused field) can focus it next. */
export function openPanelOf(el: Element | null) {
  el?.dispatchEvent(new Event(OPEN_PANEL, { bubbles: true }));
}
