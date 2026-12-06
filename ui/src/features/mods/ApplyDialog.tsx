import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ServerPackView, ServerStatus } from '../../ipc/schema';
import { useServerPackMutations } from '../../state/queries';
import { pushNotice } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { PackErrorCard } from './ServerPack';
import { applyChoices } from './serverPackRules';

type When = 'next_restart' | 'now';

/** Apply to server: the changes waiting, when the server takes them, one act. The players who play there get the new mods at
 *  their next Play, the player included, since the instance updates itself from the server. */
export function ApplyDialog({
  id,
  view,
  server,
  status,
  onClose,
}: {
  id: string;
  view: ServerPackView;
  server: string;
  status: ServerStatus | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { apply } = useServerPackMutations(id, { inline: true });
  const choices = applyChoices(status);
  const [when, setWhen] = useState<When>('next_restart');
  const adds = view.waiting.filter((w) => w.op === 'add' && !w.dependency);
  const removes = view.waiting.filter((w) => w.op === 'remove');
  const withDeps = (name: string) =>
    view.waiting.filter((w) => w.dependency && w.requiredBy.includes(name)).map((w) => w.name);
  const close = () => {
    if (apply.isPending) return;
    apply.reset();
    onClose();
  };
  const confirm = () =>
    apply.mutate({ when, head: view.head }, {
      onSuccess: (done) => {
        pushNotice({ title: t(done.result === 'applied' ? 'serverPack.done.now' : 'serverPack.done.later', { server }), body: t('serverPack.done.body') });
        onClose();
      },
    });
  return (
    <Dialog
      open
      onClose={close}
      title={
        view.waiting.length > 0
          ? t('serverPack.dialog.title', { count: view.waiting.length, server })
          : t('serverPack.dialog.resendTitle', { server })
      }
      actions={
        <>
          <Button onClick={close} disabled={apply.isPending}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" aria-disabled={apply.isPending || undefined} onClick={() => !apply.isPending && confirm()}>
            {apply.isPending ? t('serverPack.dialog.applying') : t('serverPack.dialog.confirm')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {adds.length > 0 && (
          <div className="grid gap-1">
            <p className="text-sm font-semibold">{t('serverPack.dialog.adds')}</p>
            <ul className="grid gap-0.5">
              {adds.map((change) => {
                const deps = withDeps(change.name);
                return (
                  <li key={change.file}>
                    {change.name}
                    {deps.length > 0 && <span className="text-ink-dim"> · {t('serverPack.dialog.with', { names: deps.join(', ') })}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {removes.length > 0 && (
          <div className="grid gap-1">
            <p className="text-sm font-semibold">{t('serverPack.dialog.removes')}</p>
            <ul className="grid gap-0.5">
              {removes.map((change) => (
                <li key={change.file}>{change.name}</li>
              ))}
            </ul>
          </div>
        )}
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-semibold">{t('serverPack.dialog.when')}</legend>
          {choices.map((choice) => (
            <label key={choice} className="seg seg-row text-ink" data-checked={when === choice ? '' : undefined}>
              <input type="radio" name="apply-when" className="sr-only" checked={when === choice} onChange={() => setWhen(choice)} />
              <span className="grid min-w-0 gap-0.5">
                <span>{t(choice === 'now' ? 'serverPack.dialog.now' : 'serverPack.dialog.nextRestart')}</span>
                <span className="text-sm font-normal text-ink-dim">
                  {t(choice === 'now' ? 'serverPack.dialog.nowHint' : 'serverPack.dialog.nextRestartHint')}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="text-ink-dim">{t('serverPack.dialog.everyone')}</p>
        {apply.isError && <PackErrorCard error={apply.error} view={view} />}
      </div>
    </Dialog>
  );
}
