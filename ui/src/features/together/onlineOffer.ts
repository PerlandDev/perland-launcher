/** Whether Play together online can be picked, and why not when it can't. `free`: the player can still make a free server
 *  here (a team's server is the other way, and isn't free). */
export type OnlineOffer =
  | { ok: true; free: boolean }
  | { ok: false; reason: 'linked' | 'signedOut' | 'hasServer' | 'unavailable' | 'checking' };

/** The rule the ⋯ menu's Play this with friends… follows, with the reason it is off, most telling first. */
export function onlineOffer(s: {
  /** The free server can be made from this instance (the menu's `friendsLimits`). */
  canFree: boolean;
  /** Teams the player may create a server on, from this instance. */
  teams: number;
  /** The instance already plays on a server. */
  linked: boolean;
  statusPending: boolean;
  signedIn: boolean;
  /** The free server or the teams are still being read. */
  accountPending: boolean;
  hasFreeServer: boolean;
}): OnlineOffer {
  if (s.canFree || s.teams > 0) return { ok: true, free: s.canFree };
  if (s.linked) return { ok: false, reason: 'linked' };
  if (s.statusPending || (s.signedIn && s.accountPending)) return { ok: false, reason: 'checking' };
  if (!s.signedIn) return { ok: false, reason: 'signedOut' };
  if (s.hasFreeServer) return { ok: false, reason: 'hasServer' };
  return { ok: false, reason: 'unavailable' };
}
