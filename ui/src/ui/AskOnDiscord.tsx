import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { isLauncherError } from '../ipc/errors';
import { DISCORD_INVITE } from '../state/support';
import { pushError } from '../state/toasts';
import { Button } from './Button';
import { DiscordLogo } from './DiscordLogo';
import { useSingleFlight } from './useSingleFlight';

/** A quiet key, beside a failure's own actions, that opens Perland's Discord to ask about it. Never the card's primary.
 *  Absent for a connection failure, which would keep Discord out of reach too. */
export function AskOnDiscord({ error }: { error?: unknown }) {
  const { t } = useTranslation();
  const once = useSingleFlight();
  if (isLauncherError(error) && error.category === 'network') return null;
  return (
    <Button variant="ghost" icon={<DiscordLogo />} onClick={() => once((done) => void openUrl(DISCORD_INVITE).catch(pushError).finally(done))}>
      {t('common.askOnDiscord')}
    </Button>
  );
}
