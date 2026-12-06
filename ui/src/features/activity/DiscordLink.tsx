import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { DISCORD_INVITE } from '../../state/support';
import { pushError } from '../../state/toasts';
import { DiscordLogo } from '../../ui/DiscordLogo';
import { useSingleFlight } from '../../ui/useSingleFlight';

/** The Activity bar's right end: a quiet way to Perland's Discord, out of the instances' and Play's way. Never lit. */
export function DiscordLink() {
  const { t } = useTranslation();
  const once = useSingleFlight();
  return (
    <button
      type="button"
      className="discord-link flex h-7 flex-none items-center gap-2 rounded px-2 text-sm font-semibold text-ink-dim hover:bg-raised hover:text-ink"
      aria-label={t('activity.discord')}
      title={t('activity.discordHint')}
      onClick={() => once((done) => void openUrl(DISCORD_INVITE).catch(pushError).finally(done))}
    >
      <DiscordLogo className="h-4 w-4" />
      <span className="discord-label">{t('activity.discord')}</span>
    </button>
  );
}
