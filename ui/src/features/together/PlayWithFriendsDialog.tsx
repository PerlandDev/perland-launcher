import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Instance } from '../../ipc/schema';
import { useRun } from '../../state/runStore';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import type { OnlineOffer } from './onlineOffer';

export type FriendsChoice = 'online' | 'file';

/** Play with friends (spec 2026-12-06): how to play together, before the dialog that does it. Mount it only while open. */
export function PlayWithFriendsDialog({
  instance,
  online,
  onPick,
  onClose,
}: {
  instance: Instance;
  online: OnlineOffer;
  /** Called on Continue; the caller closes this dialog and opens the one for the choice. */
  onPick: (choice: FriendsChoice) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // Off when it opens (still checking, say), the modpack is picked and stays so: an answer coming in later never moves it.
  const [picked, setPicked] = useState<FriendsChoice | null>(online.ok ? null : 'file');
  // What can't be picked never stays picked: the modpack is the way left.
  const choice: FriendsChoice = online.ok ? (picked ?? 'online') : 'file';
  // Both ways read the instance's folder, so they wait for the game to stop.
  const running = useRun(instance.id).state !== 'idle';
  const rows: { id: FriendsChoice; name: string; hint: string; disabled: boolean }[] = [
    {
      id: 'online',
      name: t('together.online'),
      hint: online.ok ? t('together.onlineHint') : t(`together.${online.reason}`),
      disabled: !online.ok,
    },
    { id: 'file', name: t('together.file'), hint: t('together.fileHint'), disabled: false },
  ];
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('together.title', { name: instance.name })}
      actions={
        <>
          {running && <p className="mr-auto self-center text-sm font-semibold">{t('together.running')}</p>}
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={running} onClick={() => onPick(choice)}>
            {t('common.continue')}
          </Button>
        </>
      }
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2">{t('together.how')}</legend>
        {rows.map((row) => (
          <label
            key={row.id}
            className={`seg seg-row ${row.disabled ? '' : 'text-ink'}`}
            data-checked={choice === row.id ? '' : undefined}
            aria-disabled={row.disabled || undefined}
          >
            <input
              type="radio"
              name="play-with-friends"
              className="sr-only"
              checked={choice === row.id}
              disabled={row.disabled}
              onChange={() => setPicked(row.id)}
            />
            <span className="grid min-w-0 gap-0.5">
              <span>
                {row.name}
                {row.id === 'online' && online.ok && online.free && <span className="tag ml-2">{t('together.free')}</span>}
              </span>
              <span className="text-sm font-normal text-ink-dim">{row.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
