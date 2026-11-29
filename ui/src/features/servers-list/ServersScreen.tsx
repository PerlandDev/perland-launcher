import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isLauncherError } from '../../ipc/errors';
import type { FreeServerPage, PublicServerCard as Card, PublicServerPage, ServerFacets, YourServersPage } from '../../ipc/schema';
import { freeListCard } from '../free-server/freeListCard';
import { qk, useServersList, useUnfollow } from '../../state/queries';
import { navigate, useRoute } from '../../state/route';
import { Button } from '../../ui/Button';
import { ErrorCard } from '../../ui/ErrorCard';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { Sentinel } from '../../ui/Sentinel';
import { PublicServerCard } from './PublicServerCard';
import { SELECT_ATTR, ServerSelectionContext, type ServerSelection } from './selection';
import { ServerPreview } from './ServerPreview';
import { ServerFilters } from './ServerFilters';
import { isFiltered, NO_FILTERS, rememberServerFilters, sessionServerFilters, type ListFilters } from './session';
import { PUBLIC_HEADING, YourServers } from './YourServers';
import { useFollowed } from './yours';

/** How many placeholder cards stand in while the first page loads. */
const SKELETONS = 4;

/** Perland's public servers: find one and press Play. The body is a stack of sections, so Your servers
 *  (#48) can take its slot above the list without moving it. Selecting a card opens its preview beside the list (spec
 *  2026-11-29, "Final direction"): the arrow keys walk the cards and the preview follows, Escape closes it and gives the
 *  card its focus back, and Open full site grows it into the server's Room, whose Back reopens it. */
export function ServersScreen() {
  const { t } = useTranslation();
  const route = useRoute();
  const qc = useQueryClient();
  const panelId = useId();
  const preview = route.name === 'servers' ? (route.preview ?? null) : null;
  // The card the player picked, while it is the one shown; after the Room's Back the list's own caches have it.
  const [picked, setPicked] = useState<Card | null>(null);
  const card = preview ? (picked?.invite === preview ? picked : cachedCard(qc, preview)) : null;
  // The select key the preview belongs to, so closing it gives that key its focus back.
  const origin = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Opened with a preview already open (the Room's Back): the selected card's key takes the focus once it shows.
  const restoring = useRef(preview !== null);
  const selection = useMemo<ServerSelection>(
    () => ({
      selected: preview,
      panelId,
      select: (next, from) => {
        origin.current = from;
        setPicked(next);
        restoring.current = false;
        navigate({ name: 'servers', preview: next.invite as string });
      },
      takeFocus: () => {
        const take = restoring.current;
        restoring.current = false;
        return take;
      },
    }),
    [preview, panelId],
  );
  const close = () => {
    restoring.current = false;
    const back = origin.current ?? root.current?.querySelector<HTMLElement>(`[${SELECT_ATTR}][aria-expanded='true']`) ?? null;
    navigate({ name: 'servers' });
    back?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const onKey = target.hasAttribute(SELECT_ATTR);
    if (event.key === 'Escape' && preview && (onKey || target.closest('.server-preview'))) {
      event.preventDefault();
      close();
      return;
    }
    if (!onKey || event.altKey || event.ctrlKey || event.metaKey) return;
    const keys = [...(root.current?.querySelectorAll<HTMLButtonElement>(`[${SELECT_ATTR}]`) ?? [])];
    const next = neighbour(keys, keys.indexOf(target as HTMLButtonElement), event.key);
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  };
  return (
    <ServerSelectionContext.Provider value={selection}>
      <div ref={root} className="servers-split" data-preview={preview ? '' : undefined} onKeyDown={onKeyDown}>
        <ScreenFrame title={t('servers.title')} subtitle={t('servers.subtitle')} wide onBack={() => navigate({ name: 'home', id: null })}>
          <div className="grid gap-10">
            <YourServers />
            <PublicServers />
          </div>
        </ScreenFrame>
        {preview && (
          <ServerPreview
            key={preview}
            id={panelId}
            invite={preview}
            card={card}
            onClose={close}
            onExpand={() => navigate({ name: 'server-room', invite: preview, tab: 'home', from: 'servers' })}
          />
        )}
      </div>
    </ServerSelectionContext.Provider>
  );
}

/** The card for `invite` in the lists already loaded (the free server, Your servers, then the public list's pages), if any. */
function cachedCard(qc: QueryClient, invite: string): Card | null {
  const free = qc.getQueryData<FreeServerPage | null>(qk.freeServer)?.server;
  if (free && free.invite === invite) return freeListCard(free);
  const yours = qc.getQueryData<YourServersPage | null>(qk.yourServers);
  const own = yours?.servers.find((c) => c.invite === invite);
  if (own) return own;
  for (const [, data] of qc.getQueriesData<{ pages: PublicServerPage[] }>({ queryKey: ['servers'] })) {
    const found = data?.pages.flatMap((p) => p.servers).find((c) => c.invite === invite);
    if (found) return found;
  }
  return null;
}

/** The select key an arrow moves to. Left and Right walk the cards in reading order; Up and Down go to the nearest card
 *  in the row above or below, and walk the order when the cards have no layout to read (one column, or none at all). */
function neighbour(keys: HTMLElement[], at: number, key: string): HTMLElement | null {
  if (at < 0) return null;
  if (key === 'ArrowRight') return keys[at + 1] ?? null;
  if (key === 'ArrowLeft') return keys[at - 1] ?? null;
  if (key === 'Home') return keys[0] ?? null;
  if (key === 'End') return keys.at(-1) ?? null;
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;
  const down = key === 'ArrowDown';
  const here = keys[at]!.getBoundingClientRect();
  const rows = keys
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => (down ? rect.top > here.bottom - 1 : rect.bottom < here.top + 1));
  if (rows.length === 0 || here.height === 0) return keys[at + (down ? 1 : -1)] ?? null;
  const row = down ? Math.min(...rows.map((r) => r.rect.top)) : Math.max(...rows.map((r) => r.rect.top));
  const x = here.left + here.width / 2;
  const inRow = rows.filter((r) => Math.abs(r.rect.top - row) < 1);
  inRow.sort((a, b) => Math.abs(a.rect.left - x) - Math.abs(b.rect.left - x));
  return inRow[0]?.el ?? null;
}

function PublicServers() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<ListFilters>(sessionServerFilters);
  useEffect(() => rememberServerFilters(filters), [filters]);
  const update = (patch: Partial<ListFilters>) => setFilters((f) => ({ ...f, ...patch }));
  // A server the player follows keeps its public card here too (hiding it would make the count and filters lie), with Unfollow.
  const followed = useFollowed();
  const unfollow = useUnfollow();
  const menuFor = (invite: string | undefined) => (invite ? { onUnfollow: () => unfollow.mutate(invite) } : undefined);

  const list = useServersList({ ...filters, offset: 0 });
  const pages = list.data?.pages ?? [];
  const servers = pages.flatMap((page) => page.servers);
  // The facets describe the whole list, not the filtered page, so the last ones seen stay while a new filter loads.
  const [facets, setFacets] = useState<ServerFacets | null>(null);
  const latest = pages[0]?.facets ?? null;
  if (latest && latest !== facets) setFacets(latest);

  const { fetchNextPage, hasNextPage, isFetchingNextPage } = list;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  // Off at the Engine, or an Engine without the list: a calm word, never an error.
  const closed = list.isError && isLauncherError(list.error) && list.error.code === 'server_list_closed';

  let body: ReactNode;
  if (list.isPending) {
    body = (
      <>
        <p role="status" className="sr-only">
          {t('common.loading')}
        </p>
        <div className="servers-grid" aria-hidden>
          {Array.from({ length: SKELETONS }, (_, i) => (
            <div key={i} className="server-tile" data-skeleton="" />
          ))}
        </div>
      </>
    );
  } else if (closed) {
    body = <p className="empty-slot">{t('errors.server_list_closed.message')}</p>;
  } else if (list.isError && servers.length === 0) {
    body = <ErrorCard error={list.error} actions={<Button onClick={() => void list.refetch()}>{t('common.retry')}</Button>} />;
  } else if (servers.length === 0) {
    body = isFiltered(filters) ? (
      <div className="empty-slot servers-nothing">
        <p>{t('servers.noMatch')}</p>
        <Button variant="ghost" onClick={() => setFilters((f) => ({ ...NO_FILTERS, sort: f.sort }))}>
          {t('servers.clearFilters')}
        </Button>
      </div>
    ) : (
      <p className="empty-slot">{t('servers.empty')}</p>
    );
  } else {
    body = (
      <>
        <ul className="servers-grid">
          {servers.map((card) => (
            <li key={card.token} className="grid">
              <PublicServerCard card={card} menu={menuFor(followed.get(card.token))} />
            </li>
          ))}
        </ul>
        {hasNextPage && (
          <div className="grid justify-items-center gap-2">
            {list.isFetchNextPageError ? (
              <ErrorCard error={list.error} actions={<Button onClick={loadMore}>{t('common.retry')}</Button>} />
            ) : (
              <>
                <Sentinel onVisible={loadMore} />
                <Button aria-disabled={isFetchingNextPage || undefined} onClick={loadMore}>
                  {isFetchingNextPage ? t('common.loading') : t('servers.loadMore')}
                </Button>
              </>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <section className="grid gap-4" aria-labelledby="public-servers">
      <h2 id={PUBLIC_HEADING} tabIndex={-1} className="text-[1.125rem] leading-tight font-bold">
        {t('servers.public')}
      </h2>
      {!closed && <ServerFilters filters={filters} facets={facets} onChange={update} />}
      {body}
    </section>
  );
}
