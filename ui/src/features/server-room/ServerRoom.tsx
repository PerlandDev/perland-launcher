import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import { isLauncherError } from '../../ipc/errors';
import type { Instance, JoinPreview, ServerSiteView } from '../../ipc/schema';
import { useInstances, useJoinPreview, useServerSite, useSettings } from '../../state/queries';
import { navigate, roomBack, roomRoute, ROOM_TABS, type RoomTab } from '../../state/route';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { ErrorCard } from '../../ui/ErrorCard';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ScreenLoading } from '../../ui/ScreenLoading';
import { useAltLeftBack } from '../../ui/useAltLeftBack';
import { AddressLine } from '../servers/AddressLine';
import { ServerPanel } from '../servers/ServerPanel';
import { StatusPill } from '../servers/StatusPill';
import { BuyDialog } from './BuyDialog';
import { CommunityTab } from './CommunityTab';
import { EventsTab } from './EventsTab';
import { HomeTab } from './HomeTab';
import { RoomHeader } from './RoomHeader';
import { StoreTab } from './StoreTab';
import { regionStyle, serverColour, type SiteRoom } from './roomTheme';

/** Back to the list: with the preview open again when the Room was opened from it. */
const backFrom = (invite: string) => () => navigate(roomBack(invite));

/** A server's launcher site, full screen under Servers (spec 2026-11-29, the Server Room): its header in its own room,
 *  then the four fixed tabs. A server without the site gets the plain server page instead, complete and never locked. */
export function ServerRoom({ invite, tab, packageId }: { invite: string; tab: RoomTab; packageId?: string }) {
  const { t } = useTranslation();
  const site = useServerSite(invite);
  const preview = useJoinPreview(invite);
  const backToServers = backFrom(invite);
  // On a package's page, Alt+Left goes back to the store first.
  useAltLeftBack(packageId !== undefined ? () => navigate(roomRoute(invite, 'store')) : backToServers);

  if (site.isPending)
    return (
      <ScreenFrame title={t('servers.open')} onBack={backToServers}>
        <ScreenLoading label={t('serverRoom.loading')} onRetry={() => void site.refetch()} />
      </ScreenFrame>
    );
  if (site.isError)
    return (
      <ScreenFrame title={t('servers.open')} onBack={backToServers}>
        <ErrorCard error={site.error} actions={<Button onClick={() => void site.refetch()}>{t('common.retry')}</Button>} />
      </ScreenFrame>
    );
  if (!site.data || !site.data.launcher) return <PlainPage name={site.data?.name ?? preview.data?.name ?? ''} invite={invite} preview={preview.data} />;
  return <Room invite={invite} site={site.data} tab={tab} packageId={packageId} preview={preview.data} />;
}

function Room({ invite, site, tab, packageId, preview }: { invite: string; site: ServerSiteView; tab: RoomTab; packageId?: string; preview: JoinPreview | undefined }) {
  const { t } = useTranslation();
  const backToServers = backFrom(invite);
  const titleId = useId();
  const panelId = useId();
  // "Use my theme everywhere" keeps the player's room in the Room's area too.
  const mine = useSettings().data?.serverRooms === false;
  const region = regionStyle(site, mine);
  const room: SiteRoom | null = region['data-room'] ? site.room : null;
  const srv = site.serverColour && site.room ? serverColour(site.serverColour, room) : null;
  // A site that sells nothing and lists nothing has no Store tab; a page that turns Community off has no Community tab.
  const tabs = ROOM_TABS.filter((id) => (id !== 'store' || site.packages.length > 0) && (id !== 'community' || site.page.communityTab));
  // A tab the site doesn't have shows Home.
  const shown: RoomTab = tabs.includes(tab) ? tab : 'home';
  // The purchase being followed after Buy, and the package it was for.
  const [buying, setBuying] = useState<{ receiptKey: string; packageId: string | null } | null>(null);
  // Paid: Play the server's linked instance and join it, or add the server when no instance is linked yet.
  const play = () => {
    const id = preview?.existing ?? null;
    setBuying(null);
    if (!id) {
      navigate({ name: 'joinServer', invite });
      return;
    }
    commands
      .play(id, true)
      .then(() => navigate({ name: 'home', id }))
      .catch((error: unknown) => {
        if (isLauncherError(error) && error.code === 'already_running') navigate({ name: 'home', id });
        else pushError(error);
      });
  };
  return (
    <section aria-labelledby={titleId} className="room" data-room-area="" data-compact={shown !== 'home' ? '' : undefined} {...region}>
      <RoomHeader invite={invite} site={site} room={room} srv={srv} preview={preview} titleId={titleId} onBack={backToServers} />
      <RoomTabs invite={invite} tab={shown} tabs={tabs} panelId={panelId} label={t('serverRoom.tabsLabel', { server: site.name })} />
      <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${shown}`} tabIndex={0} className="room-panel">
        {shown === 'home' && <HomeTab invite={invite} site={site} hasInstance={Boolean(preview?.existing)} onPlay={play} />}
        {shown === 'events' && <EventsTab invite={invite} name={site.name} page={site.page} />}
        {shown === 'community' && <CommunityTab site={site} />}
        {shown === 'store' && (
          <StoreTab invite={invite} site={site} packageId={packageId} onBuyStarted={(receiptKey) => setBuying({ receiptKey, packageId: packageId ?? null })} />
        )}
      </div>
      <BuyDialog
        receiptKey={buying?.receiptKey ?? null}
        site={site}
        packageId={buying?.packageId ?? null}
        onClose={() => setBuying(null)}
        onPlay={play}
        onPurchases={() => {
          setBuying(null);
          navigate({ name: 'profile' });
        }}
      />
    </section>
  );
}

/** Home, Store, Events & news, Community: the same four on every server. Each is a route, so Back and the Lobby keys can
 *  open one; the arrows, Home and End walk them, and the chosen one is pressed into its slot with the lime lamp. */
function RoomTabs({ invite, tab, tabs, panelId, label }: { invite: string; tab: RoomTab; tabs: readonly RoomTab[]; panelId: string; label: string }) {
  const { t } = useTranslation();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const open = (next: RoomTab) => navigate(roomRoute(invite, next));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(tab);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : null;
    const next = step !== null ? (at + step + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null || event.altKey) return;
    event.preventDefault();
    open(tabs[next]!);
    buttons.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="room-tabs" onKeyDown={onKeyDown}>
      {tabs.map((id, index) => (
        <button
          key={id}
          ref={(el) => {
            buttons.current[index] = el;
          }}
          type="button"
          role="tab"
          id={`${panelId}-${id}`}
          className="seg"
          aria-selected={id === tab}
          aria-controls={panelId}
          data-checked={id === tab ? '' : undefined}
          tabIndex={id === tab ? 0 : -1}
          onClick={() => open(id)}
        >
          {t(`serverRoom.tabs.${id}`)}
        </button>
      ))}
    </div>
  );
}

/** Today's server page, in the launcher's own look: status, address and the instance's live plates when one is linked,
 *  or a way to add the server. Nothing greyed, locked or missing. */
function PlainPage({ name, invite, preview }: { name: string; invite: string; preview: JoinPreview | undefined }) {
  const { t } = useTranslation();
  const backToServers = backFrom(invite);
  const instances = useInstances();
  const existing = preview?.existing ?? null;
  const instance: Instance | undefined = existing ? instances.data?.instances.find((i) => i.id === existing) : undefined;
  return (
    <ScreenFrame title={name || t('servers.open')} onBack={backToServers} backLabel={t('servers.open')}>
      {instance ? (
        <ServerPanel instance={instance} />
      ) : existing && instances.isPending ? null : (
        <div className="grid justify-items-start gap-4">
          {preview && (
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={preview.status} players={preview.players} gone={false} />
              <AddressLine address={preview.address} join={preview.join} />
            </div>
          )}
          {!existing && (
            <Button variant="primary" onClick={() => navigate({ name: 'joinServer', invite })}>
              {t('serverRoom.add')}
            </Button>
          )}
        </div>
      )}
    </ScreenFrame>
  );
}
