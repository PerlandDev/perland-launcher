import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Marquee } from '../../art/Marquee';
import { initials } from '../../art/monogram';
import { useArtPalette } from '../../art/palette';
import { PlotIcon } from '../../art/PlotIcon';
import { commands } from '../../ipc/commands';
import type { NewsPostView, PackageView, PublicServerCard, ServerSiteView } from '../../ipc/schema';
import { useJoinPreview, useServerIcon, useServerNews, useServerSite, useSettings } from '../../state/queries';
import { navigate } from '../../state/route';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { Close, ExternalLink, Megaphone, Scale } from '../../ui/Icon';
import { parseNewsTime } from '../news/newsRules';
import { countdownWords, useMinuteNow } from '../server-room/countdown';
import { formatAmount } from '../server-room/price';
import { eventWords, roomEvents, type RoomEvent } from '../server-room/roomEvents';
import { regionStyle, roomPalette, serverColour, type SiteRoom } from '../server-room/roomTheme';
import { PackageArt } from '../server-room/storeParts';
import { StatusPill } from '../servers/StatusPill';
import { categoryName, gameLine, listStatusWord } from './labels';
import { JoinFromMinecraft } from './PublicServerCard';
import { usePlay } from './usePlay';
import { isFreeListCard } from '../free-server/freeListCard';
import { usePlayFreeServer } from '../free-server/usePlayFreeServer';

/** How long the banner takes to grow into the Room's header: three snapped steps, never a glide. */
export const GROW_MS = 180;
/** Packages the premium preview lists, and news lines the plain one does. */
const PACKAGES_SHOWN = 3;
/** The Room's header heights (app.css `.room-head`), which the banner grows to. */
const ROOM_HEAD_PX = 232;
const ROOM_HEAD_SHORT_PX = 150;
const NEWS_SHOWN = 2;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The panel beside the Servers list (spec 2026-11-29, "Final direction": D1, D1n, D2). A server with the launcher site
 *  shows its banner, crest, players, tagline, next event, three packages, the latest news, and Open full site beside Play,
 *  which grows the banner into the Room. Any other server gets the same panel in the launcher's own look: complete, never
 *  locked. Owner text is drawn only as text. `card` is the list's card when the list has it; without it the panel reads the
 *  invite's own preview for the status and the address. */
export function ServerPreview({
  invite,
  card,
  id,
  onClose,
  onExpand,
}: {
  invite: string;
  card: PublicServerCard | null;
  id?: string;
  onClose(): void;
  onExpand(): void;
}) {
  const { t } = useTranslation();
  const site = useServerSite(invite);
  const view = site.data ?? null;
  // Without the list's card, the invite's own preview says how the server is doing.
  const join = useJoinPreview(card ? '' : invite);
  const name = view?.name || card?.displayName || card?.name || join.data?.name || '';
  // While the site loads the card's flag shapes the panel; a site that can't be read gets the plain panel.
  const premium = view ? view.launcher : !site.isError && Boolean(card?.site?.launcher);
  const [growing, setGrowing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const expand = () => {
    if (growing) return;
    if (reducedMotion()) {
      onExpand();
      return;
    }
    // The banner grows toward the Room's full width: from the panel's width to the area's beside the rail.
    const panel = ref.current;
    const area = panel?.parentElement;
    const banner = panel?.querySelector<HTMLElement>('.server-preview-banner');
    if (panel && area && banner && banner.offsetWidth > 0 && banner.offsetHeight > 0) {
      panel.style.setProperty('--grow', String(Math.max(1, area.offsetWidth / banner.offsetWidth)));
      // The Room's header: 232px, or 150px under 700px of window height.
      const head = window.innerHeight < 700 ? ROOM_HEAD_SHORT_PX : ROOM_HEAD_PX;
      panel.style.setProperty('--grow-y', String(Math.max(1, head / banner.offsetHeight)));
    }
    setGrowing(true);
    timer.current = setTimeout(onExpand, GROW_MS);
  };
  const mine = useSettings().data?.serverRooms === false;
  const region: { 'data-room'?: string; style?: CSSProperties } = premium && view ? regionStyle(view, mine) : {};
  const room: SiteRoom | null = region['data-room'] && view ? view.room : null;
  const srv = premium && view?.serverColour && view.room ? serverColour(view.serverColour, room) : null;
  const status = card ? { status: card.status, players: card.players } : { status: join.data?.status ?? null, players: join.data?.players ?? null };
  return (
    <aside
      ref={ref}
      id={id}
      className="server-preview"
      data-premium={premium ? '' : undefined}
      data-room-area={premium ? '' : undefined}
      data-grow={growing ? '' : undefined}
      aria-label={t('servers.preview.label', { name })}
      aria-busy={site.isPending || undefined}
      {...region}
    >
      {premium ? (
        <Banner invite={invite} name={name} view={view} room={room} srv={srv} onClose={onClose} />
      ) : (
        <PlainHead card={card} invite={invite} name={name} game={card ? gameLine(t, card) : null} onClose={onClose} />
      )}
      <div className="server-preview-body">
        {site.isPending && (
          <p role="status" className="sr-only">
            {t('common.loading')}
          </p>
        )}
        <div className="server-preview-pills">
          <StatusPill status={status.status} players={status.players} gone={false} word={card ? listStatusWord(t, card) : undefined} live={false} />
          {premium && card && card.categories.length > 0 && (
            <span className="server-preview-pill">{card.categories.map((c) => categoryName(t, c)).join(' · ')}</span>
          )}
        </div>
        {!premium && card?.address && <JoinFromMinecraft address={card.address} />}
        {view?.page.tagline?.trim() && (
          // Owner text: a text node, never markup.
          <p className="server-preview-tagline" lang={view.page.language ?? undefined}>
            {view.page.tagline}
          </p>
        )}
        {premium && view ? <PremiumBody invite={invite} view={view} /> : <PlainBody invite={invite} name={name} view={view} />}
      </div>
      <div className="server-preview-actions">
        {premium && view?.launcher && (
          <Button className="server-preview-expand" icon={<Scale aria-hidden />} aria-disabled={growing || undefined} onClick={expand}>
            {t('servers.preview.openSite')}
          </Button>
        )}
        <PreviewPlay invite={invite} card={card} />
      </div>
    </aside>
  );
}

/** The premium head: the server's banner (or its landscape in its own room) in its molding, the close key on a plate, and
 *  the crest and name at its foot, as the Room's header draws them. This is what grows into the Room. */
function Banner({
  invite,
  name,
  view,
  room,
  srv,
  onClose,
}: {
  invite: string;
  name: string;
  view: ServerSiteView | null;
  room: SiteRoom | null;
  srv: string | null;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const page = useArtPalette();
  const palette = useMemo(() => roomPalette(room, srv, page), [room, srv, page]);
  return (
    <div className="server-preview-banner">
      <Marquee seed={invite} attract={false} banner={view?.bannerUrl ?? null} palette={palette} className="room-art" />
      <div className="room-molding" aria-hidden />
      <CloseKey label={t('servers.preview.close')} onClose={onClose} />
      <div className="server-preview-ident">
        <div className="room-crest server-preview-crest" aria-hidden>
          {view?.crestUrl ? <img src={view.crestUrl} alt="" draggable={false} /> : <span>{initials(name)}</span>}
        </div>
        <h2 className="server-preview-name font-display" lang={view?.page.language ?? undefined}>
          {name}
        </h2>
      </div>
    </div>
  );
}

/** The plain head: the server's icon (or its plot), the name and the game line, and the close key. */
function PlainHead({ card, invite, name, game, onClose }: { card: PublicServerCard | null; invite: string; name: string; game: string | null; onClose(): void }) {
  const { t } = useTranslation();
  const icon = useServerIcon(card?.token ?? '', card?.iconVersion ?? null);
  const [failed, setFailed] = useState<string | null>(null);
  const src = icon.data && icon.data !== failed ? icon.data : null;
  return (
    <div className="server-preview-head">
      <span className="server-icon server-preview-icon">
        {src ? <img src={src} alt="" draggable={false} onError={() => setFailed(src)} /> : <PlotIcon seed={card?.name ?? invite} size={56} />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="server-preview-plain-name font-display">{name}</h2>
        {game && <p className="text-sm text-ink-dim">{game}</p>}
      </div>
      <CloseKey label={t('servers.preview.close')} onClose={onClose} />
    </div>
  );
}

function CloseKey({ label, onClose }: { label: string; onClose(): void }) {
  return <Button size="icon" className="server-preview-close" aria-label={label} title={label} icon={<Close />} onClick={onClose} />;
}

/** The premium body: the next event ringed in the server's colour, three packages, the latest news line. */
function PremiumBody({ invite, view }: { invite: string; view: ServerSiteView }) {
  const { t, i18n } = useTranslation();
  const now = useMinuteNow();
  const news = useServerNews(invite, true);
  const storeId = useId();
  const posts = news.data?.posts ?? [];
  const next = roomEvents(view.page, posts, now)[0] ?? null;
  const lang = view.page.language ?? undefined;
  const packages = shownPackages(view);
  const latest = posts.find((p) => p.type !== 'event') ?? null;
  return (
    <>
      {next && (
        <div className="server-preview-event">
          <b lang={next.fromPage ? lang : undefined}>{next.title}</b>
          <span className="tabular">{eventLine(next, now, t, i18n.language)}</span>
        </div>
      )}
      {packages.length > 0 && (
        <div className="server-preview-store">
          <p id={storeId} className="server-preview-h">
            {t('servers.preview.fromStore')}
          </p>
          <ul aria-labelledby={storeId} className="server-preview-packages">
            {packages.map((pkg) => (
              <li key={pkg.id}>
                <PackageArt invite={invite} pkg={pkg} initial />
                <span className="server-preview-package-name" lang={lang}>
                  {pkg.name}
                </span>
                <span className="tabular text-ink-dim">{formatAmount(pkg.priceMinor, pkg.currency, i18n.language)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {latest && <NewsLines posts={[latest]} />}
    </>
  );
}

/** The plain body: the latest news, then "Support …" with the web store when the server sells. */
function PlainBody({ invite, name, view }: { invite: string; name: string; view: ServerSiteView | null }) {
  const { t } = useTranslation();
  const news = useServerNews(invite, true);
  const newsId = useId();
  const latest = (news.data?.posts ?? []).filter((p) => p.type !== 'event').slice(0, NEWS_SHOWN);
  return (
    <>
      {latest.length > 0 && (
        <div>
          <p id={newsId} className="server-preview-h">
            {t('servers.preview.news')}
          </p>
          <NewsLines posts={latest} labelledBy={newsId} />
        </div>
      )}
      {view?.selling && (
        <div className="server-preview-support">
          <b>{t('servers.preview.support', { name })}</b>
          <p className="text-sm text-ink-dim">{t('servers.preview.supportBody')}</p>
          <button type="button" className="server-preview-link" onClick={() => void commands.openLink(`${invite}/store`).catch(pushError)}>
            <ExternalLink aria-hidden />
            {t('servers.preview.openStore')}
          </button>
        </div>
      )}
    </>
  );
}

/** News titles, each with its date: plain lines, never a feed. */
function NewsLines({ posts, labelledBy }: { posts: NewsPostView[]; labelledBy?: string }) {
  const { t, i18n } = useTranslation();
  const date = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' });
  return (
    <ul className="server-preview-news" aria-labelledby={labelledBy}>
      {posts.map((post) => {
        const created = parseNewsTime(post.createdAt);
        return (
          <li key={post.id}>
            <Megaphone aria-hidden />
            <span>{post.type === 'modpack' ? t('news.modpack.title') : post.title}</span>
            {created !== null && <span className="tabular text-ink-dim">· {date.format(created)}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Play: exactly the card's own Play when the list has the card (the free server's goes through `free_server_play`, any
 *  other adds, follows and joins like the card's). Without the card the invite is added first, and the key says so. It
 *  stands raised and lights only under the pointer or keyboard focus, like the card's. */
function PreviewPlay({ invite, card }: { invite: string; card: PublicServerCard | null }) {
  const { t } = useTranslation();
  if (!card) {
    return (
      <Button size="lg" className="server-preview-add" onClick={() => navigate({ name: 'joinServer', invite })}>
        {t('serverRoom.add')}
      </Button>
    );
  }
  return <CardPlay card={card} />;
}

function CardPlay({ card }: { card: PublicServerCard }) {
  const { t } = useTranslation();
  const free = usePlayFreeServer();
  // A Your servers card follows only when it is a followed one; the public list's always does.
  const follow = 'relation' in card ? card.relation === 'followed' : true;
  const play = usePlay(card, follow, isFreeListCard(card) ? free.run : undefined);
  return (
    <Button
      size="lg"
      className="server-tile-play server-preview-play"
      disabled={!(card.joinable && card.invite !== null)}
      aria-disabled={play.busy || undefined}
      onClick={play.run}
    >
      {play.busy ? t('servers.joining') : t('play.play')}
    </Button>
  );
}

/** "Today 8:00 PM · in 2 h 14 min", as Home reads it; one under way or running out keeps its own countdown. */
function eventLine(event: RoomEvent, now: Date, t: TFunction, lang: string): string {
  const words = eventWords(event, now, t, lang);
  return `${words.when} · ${event.state === 'soon' ? countdownWords(now, new Date(event.at), t) : words.countdown}`;
}

/** The packages the preview lists: the page's featured one first, then the rest in the store's order. */
function shownPackages(view: ServerSiteView): PackageView[] {
  const featured = view.packages.find((p) => p.id === view.page.featuredPackageId) ?? view.packages.find((p) => p.featured);
  const rest = view.packages.filter((p) => p !== featured);
  return (featured ? [featured, ...rest] : rest).slice(0, PACKAGES_SHOWN);
}

