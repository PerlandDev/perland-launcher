import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { DISCORD_INVITE } from '../../state/support';
import { pushError } from '../../state/toasts';
import { DiscordLogo } from '../../ui/DiscordLogo';
import { useSingleFlight } from '../../ui/useSingleFlight';

/** The window's bottom-right corner: a quiet way to Perland's Discord, out of the instances' and Play's way. Never lit. */
export function DiscordLink() {
  const { t } = useTranslation();
  const once = useSingleFlight();
  return (
    <button
      type="button"
      className="corner-key discord-link"
      aria-label={t('activity.discord')}
      title={t('activity.discordHint')}
      onClick={() => once((done) => void openUrl(DISCORD_INVITE).catch(pushError).finally(done))}
    >
      <DiscordLogo />
      <span className="discord-label">{t('activity.discord')}</span>
    </button>
  );
}
