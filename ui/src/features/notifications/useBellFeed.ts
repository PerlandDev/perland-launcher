import { useQueries } from '@tanstack/react-query';
import { serverNewsQuery, useInstances, useMedals, useUpdate } from '../../state/queries';
import { useBellDismissed } from '../../state/bellDismissed';
import { bellItems, withoutDismissed, type BellItem } from './bellRules';

/** The bell's rows, from what the launcher reads anyway: the update state, the medals, and the newest news page of each
 *  instance made from a Perland invite (one read per invite, shared with Home's news line), less the rows the player closed. */
export function useBellFeed(): BellItem[] {
  const instances = useInstances().data?.instances ?? [];
  const servers: { invite: string; name: string }[] = [];
  for (const instance of instances) {
    if (instance.source.kind !== 'perland') continue;
    const invite = instance.source.invite;
    if (!servers.some((s) => s.invite === invite)) servers.push({ invite, name: instance.name });
  }
  const pages = useQueries({ queries: servers.map((s) => serverNewsQuery(s.invite)) });
  const update = useUpdate().data;
  const medals = useMedals().data?.medals ?? [];
  const dismissed = useBellDismissed();
  const items = bellItems({
    update,
    news: servers.map((s, i) => ({ ...s, page: pages[i]?.data ?? null })),
    medals,
    now: new Date(),
  });
  // What the player closed never comes back, nor lights the bell.
  return withoutDismissed(items, dismissed);
}
