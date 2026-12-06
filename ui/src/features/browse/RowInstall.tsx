import { useTranslation } from 'react-i18next';
import type { SearchHit } from '../../ipc/schema';
import { useInstances, useServerPack } from '../../state/queries';
import { Button } from '../../ui/Button';
import { isServer } from '../home/labels';
import { InstallDialog } from './InstallDialog';
import { useInstallFlow } from './useInstallFlow';

/** Install from a scoped result row: newest fitting version, same confirm rules. Never lit. On an instance of the player's
 *  own server a mod may go to the server or stay on this computer, which only the project page can tell (a result has no
 *  sides), so the row opens it instead. */
export function RowInstall({ hit, instanceId, onOpen }: { hit: SearchHit; instanceId: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const flow = useInstallFlow();
  const instance = useInstances().data?.instances.find((i) => i.id === instanceId);
  const serverPack = useServerPack(instanceId, instance ? isServer(instance) : false);
  if (hit.kind === 'mod' && serverPack.data?.editable) return <Button onClick={onOpen}>{t('serverPack.browse.row')}</Button>;
  const asking = instance !== undefined && isServer(instance) && serverPack.isPending;
  return (
    <>
      <Button
        disabled={flow.busy || asking}
        onClick={() => void flow.start({ project: hit.projectId, version: null, target: { kind: 'instance', id: instanceId } })}
      >
        {flow.busy ? t('project.installing') : t('browse.install')}
      </Button>
      {flow.confirming && (
        <InstallDialog view={flow.confirming} busy={flow.busy} onConfirm={() => void flow.install(flow.confirming!)} onClose={flow.cancel} />
      )}
    </>
  );
}
