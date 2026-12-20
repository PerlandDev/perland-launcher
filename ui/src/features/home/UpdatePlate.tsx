import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import type { Instance } from '../../ipc/schema';
import { qk, usePackStatus } from '../../state/queries';
import { useRun } from '../../state/runStore';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { Download, Package, Undo } from '../../ui/Icon';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { GoBackDialog } from './GoBackDialog';
import { changeLine, isServer } from './labels';
import { useRestorePoint } from './useRestorePoint';

/** The marquee plate above the name. After a sync it says what changed; between plays it
 *  offers the update (never lit: Play is the one lit button). */
export function UpdatePlate({ instance }: { instance: Instance }) {
  const { t } = useTranslation();
  const run = useRun(instance.id);
  const status = usePackStatus(instance.id, true);
  const updateOnce = useSingleFlight();
  const qc = useQueryClient();
  const point = useRestorePoint(instance.id).data ?? null;
  const [confirming, setConfirming] = useState(false);
  if (run.state !== 'idle') return null;
  if (instance.updateHold) {
    // The player went back: updates wait for them, and the plate keeps saying so (it has no dismiss).
    const again = () =>
      updateOnce(
        (done) =>
          void commands
            .packUpdateAgain(instance.id)
            .then(() => qc.invalidateQueries({ queryKey: qk.instances }))
            .catch(pushError)
            .finally(done),
      );
    return (
      <div className="marquee-plate plate-row pack-row" data-tone="info">
        <Package aria-hidden />
        <span role="status" className="pack-row-words">
          {isServer(instance)
            ? t('restore.heldServer', { server: instance.server?.name || instance.name })
            : t('restore.held')}
        </span>
        <Button variant="ghost" icon={<Download />} onClick={again}>
          {t('restore.updateAgain')}
        </Button>
      </div>
    );
  }
  const synced = run.lastExit?.synced ?? null;
  if (synced) {
    const kept = synced.keptModified.length;
    const setAside = synced.setAside.length;
    return (
      <div className="marquee-plate plate-row pack-row" data-tone="ok">
        <Package aria-hidden />
        <span role="status" className="pack-row-words">
          {synced.fromVersion ? t('update.updatedTo', { version: synced.toVersion }) : t('update.installed', { version: synced.toVersion })}
          {kept > 0 && ` · ${t('update.kept', { count: kept })}`}
          {setAside > 0 && ` · ${t('update.setAside', { count: setAside })}`}
        </span>
        {point?.kind === 'beforeChange' && (
          // Quiet on purpose: a ghost key beside the news, so Play stays the one thing that lights.
          <Button variant="ghost" icon={<Undo />} onClick={() => setConfirming(true)}>
            {t('restore.plateAction')}
          </Button>
        )}
        {confirming && point && <GoBackDialog instance={instance} point={point} onClose={() => setConfirming(false)} />}
      </div>
    );
  }
  const update = status.data?.update ?? null;
  if (isServer(instance)) {
    // Server instances always update when played: the plate only says so, with no Update button.
    return update ? (
      <p className="marquee-plate plate-row" data-lamp="info" role="status">
        {t('server.updated')}
      </p>
    ) : null;
  }
  if (status.data?.checkError) {
    return <p className="marquee-plate text-ink-dim">{t('update.checkFailed')}</p>;
  }
  return null;
}

/** The pack's update on offer, a row under the version line like a server's rows (owner's choice, 2026-12-20). It names
 *  itself the modpack's, led by the pack's own pixel package, so it never reads as the launcher's update. Raised, never
 *  lit: Play stays the one lit key. Servers update when played, so their plate keeps the top row. */
export function PackUpdateOffer({ instance }: { instance: Instance }) {
  const { t } = useTranslation();
  const run = useRun(instance.id);
  const status = usePackStatus(instance.id, true);
  const updateOnce = useSingleFlight();
  const update = status.data?.update ?? null;
  if (run.state !== 'idle' || instance.updateHold || isServer(instance) || !update) return null;
  const counts = { added: update.added.length, updated: update.updated.length, removed: update.removed.length };
  return (
    <div className="marquee-plate plate-row pack-row" data-tone="info" role="status">
      <Package aria-hidden />
      <span className="pack-row-words">
        <span className="block font-semibold">
          {update.fromVersion
            ? t('update.packTitle', { from: update.fromVersion, to: update.toVersion })
            : t('update.packTitleNew', { to: update.toVersion })}
        </span>
        <span className="tabular block text-sm text-ink-dim">{changeLine(t, counts)}</span>
      </span>
      {/* A ghost key with its icon, like Go back: the row stays quiet, and Play the one thing that lights. */}
      <Button variant="ghost" icon={<Download />} onClick={() => updateOnce((done) => void commands.packUpdate(instance.id).catch(pushError).finally(done))}>
        {t('update.update')}
      </Button>
    </div>
  );
}
