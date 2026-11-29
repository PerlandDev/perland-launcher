import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Marquee } from '../../art/Marquee';
import { useArtPalette } from '../../art/palette';
import { initials } from '../../art/monogram';
import type { JoinPreview, ServerSiteView } from '../../ipc/schema';
import { Button } from '../../ui/Button';
import { ChevronDown } from '../../ui/Icon';
import { StatusPill } from '../servers/StatusPill';
import { roomPalette, type SiteRoom } from './roomTheme';

/** The Room's marquee: the server's art (or the launcher's landscape lit in the Room's palette with the server's colour
 *  as its lamp), framed by a T-molding in the server's colour, with Back, the crest, the name in Bungee shaded in the
 *  server's colour, the tagline and the live player count on laminate plates. Nothing here lights. */
export function RoomHeader({
  invite,
  site,
  room,
  srv,
  preview,
  titleId,
  onBack,
}: {
  invite: string;
  site: ServerSiteView;
  /** The room the area is painted in; null when it keeps the player's. */
  room: SiteRoom | null;
  /** The server's colour as drawn (already stepped for contrast), or null. */
  srv: string | null;
  preview: JoinPreview | undefined;
  titleId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const page = useArtPalette();
  const palette = useMemo(() => roomPalette(room, srv, page), [room, srv, page]);
  const tagline = site.page.tagline?.trim() || null;
  const lang = site.page.language ?? undefined;
  return (
    <header className="room-head">
      <Marquee seed={invite} attract={false} banner={site.bannerUrl} palette={palette} className="room-art" />
      <div className="room-molding" aria-hidden />
      <div className="room-back">
        <Button
          size="md"
          className="room-back-key"
          aria-keyshortcuts="Alt+ArrowLeft"
          title={t('common.backTitle', { label: t('servers.open') })}
          onClick={onBack}
          icon={<ChevronDown className="rotate-90" aria-hidden />}
        >
          {t('servers.open')}
        </Button>
      </div>
      <div className="room-ident">
        <Crest name={site.name} url={site.crestUrl} />
        <div className="min-w-0 flex-1">
          <h1 id={titleId} className="room-name font-display" lang={lang}>
            {site.name}
          </h1>
          <div className="room-plates">
            {/* Owner text: a text node, never markup. */}
            {tagline && (
              <p className="marquee-plate room-tagline" lang={lang}>
                {tagline}
              </p>
            )}
            {preview && <StatusPill status={preview.status} players={preview.players} gone={false} />}
          </div>
        </div>
      </div>
    </header>
  );
}

/** The server's crest: its icon on a plate in its colour, or its initials when it has none. Signage, never a key. */
function Crest({ name, url }: { name: string; url: string | null }) {
  return (
    <div className="room-crest" aria-hidden>
      {url ? <img src={url} alt="" draggable={false} /> : <span>{initials(name)}</span>}
    </div>
  );
}
