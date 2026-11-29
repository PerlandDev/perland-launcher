import type { FreeServerCard as FreeServer, PublicServerCard as Card } from '../../ipc/schema';

const LIST_STATUSES: readonly string[] = ['online', 'starting', 'sleeping', 'offline'];
/** Statuses where Play can't do anything: the server isn't there yet, is going, or is out of space. */
const UNPLAYABLE: readonly string[] = ['creating', 'deleting', 'stopped'];

/** The player's free server as a list card: its pill, Play and address from the Engine's own word. A word the app doesn't
 *  know keeps the card's status. It keeps the free server's own fields, so `isFreeListCard` tells it apart (its Play is
 *  `free_server_play`, wherever it is pressed). */
export function freeListCard(server: FreeServer): Card & FreeServer {
  const unplayable = UNPLAYABLE.includes(server.freeStatus) || server.disk.over;
  return {
    ...server,
    status: pillStatus(server),
    joinable: server.invite !== null && !unplayable,
    // Out of space or not there yet, the address would only invite a join that can't happen.
    address: unplayable ? null : server.address,
  };
}

/** Whether a list card is the player's own free server, whose Play goes through `free_server_play`. */
export function isFreeListCard(card: Card): card is Card & FreeServer {
  return 'freeStatus' in card;
}

function pillStatus(server: FreeServer): Card['status'] {
  if (server.freeStatus === 'creating' || server.freeStatus === 'deleting') return 'starting';
  if (server.freeStatus === 'stopped') return 'offline';
  return LIST_STATUSES.includes(server.freeStatus) ? (server.freeStatus as Card['status']) : server.status;
}
