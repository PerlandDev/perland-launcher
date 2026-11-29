import { useTranslation } from 'react-i18next';
import { useSaveSettings, useSettings } from '../../state/queries';
import { Dialog } from '../../ui/Dialog';
import { ErrorCard } from '../../ui/ErrorCard';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { DATA_SHARING_CHANGED_ID, DataSharingChoice } from './DataSharingChoice';

/** The question for a player who was here before it existed. It can't be dismissed: only an answer (saved) closes it. */
export function DataSharingDialog({ open, onAnswered }: { open: boolean; onAnswered: () => void }) {
  const { t } = useTranslation();
  const settings = useSettings();
  const save = useSaveSettings({ inline: true });
  const answerOnce = useSingleFlight();

  const choose = (answer: 'share' | 'dontShare') => {
    const current = settings.data;
    if (!current) return;
    answerOnce((done) => save.mutate({ ...current, anonymousData: answer }, { onSuccess: onAnswered, onSettled: done }));
  };

  return (
    <Dialog open={open} role="alertdialog" dismissible={false} describedBy={DATA_SHARING_CHANGED_ID} title={t('dataSharing.title')} onClose={() => {}}>
      <div className="grid gap-4">
        <DataSharingChoice changed busy={!settings.data || save.isPending} onChoose={choose} />
        {save.isError && <ErrorCard error={save.error} />}
      </div>
    </Dialog>
  );
}
