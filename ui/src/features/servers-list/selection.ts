import { createContext, useContext } from 'react';
import type { PublicServerCard } from '../../ipc/schema';

/** The Servers list's selection: the server whose preview is open beside the list (its canonical invite), and how a card
 *  picks itself. Outside the list (no provider) a card can't be selected. */
export interface ServerSelection {
  selected: string | null;
  /** The preview panel's id, for the cards' `aria-controls`. */
  panelId: string;
  select(card: PublicServerCard, from: HTMLElement): void;
  /** True once, for the selected card's key, when the list opened with a preview already open (back from the Room): that
   *  key takes the focus, so a keyboard player is where they left. */
  takeFocus(): boolean;
}

export const ServerSelectionContext = createContext<ServerSelection | null>(null);

/** The card's select props, or null when the card can't be selected (outside the list, or a server without an invite). */
export function useCardSelection(card: PublicServerCard) {
  const selection = useContext(ServerSelectionContext);
  if (!selection || !card.invite) return null;
  return {
    selected: selection.selected === card.invite,
    panelId: selection.panelId,
    select: (from: HTMLElement) => selection.select(card, from),
    takeFocus: selection.takeFocus,
  };
}

/** The attribute every card's select key carries, so the list can walk them with the arrow keys. */
export const SELECT_ATTR = 'data-server-select';
