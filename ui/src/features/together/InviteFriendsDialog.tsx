import { useTranslation } from 'react-i18next';
import type { Instance } from '../../ipc/schema';
import { Button } from '../../ui/Button';
import { CopyRow } from '../../ui/CopyRow';
import { Dialog } from '../../ui/Dialog';
import { inviteOf } from '../home/labels';

/** Invite friends (spec 2026-12-06): a server instance's invite link, out of the ⋯ menu. Copying works while the game
 *  runs. Mount it only while open. */
export function InviteFriendsDialog({ instance, onClose }: { instance: Instance; onClose: () => void }) {
  const { t } = useTranslation();
  const invite = inviteOf(instance);
  if (!invite) return null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('together.inviteTitle', { name: instance.name })}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <div className="grid gap-4">
        <p>{instance.game.loader ? t('together.inviteMods') : t('together.inviteVanilla')}</p>
        <CopyRow text={invite} label={t('together.inviteLink')} copy={t('server.copyLink')} copied={t('together.inviteCopied')} />
        {instance.server?.whitelisted && <p className="font-semibold">{t('together.inviteOnly')}</p>}
        <p className="text-sm text-ink-dim">{t('together.otherLauncher')}</p>
      </div>
    </Dialog>
  );
}
