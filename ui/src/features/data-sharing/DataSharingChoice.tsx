import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { WHAT_IS_SENT } from '../../state/privacy';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';

/**
 * The body of the anonymous-data question: what is sent, why, what is removed, and two buttons of equal weight.
 * While `busy` the buttons are aria-disabled, not disabled, so keyboard focus stays on the one pressed.
 * The caller renders the heading (`dataSharing.title`) and decides what an answer does.
 */
/** The id of the line that says the rules changed; a dialog around this body points `aria-describedby` at it. */
export const DATA_SHARING_CHANGED_ID = 'data-sharing-changed';

export function DataSharingChoice({
  changed = false,
  busy = false,
  onChoose,
}: {
  changed?: boolean;
  busy?: boolean;
  onChoose: (answer: 'share' | 'dontShare') => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4">
      {changed && <p id={DATA_SHARING_CHANGED_ID} className="font-semibold">{t('dataSharing.changed')}</p>}
      <p className="text-ink-dim">{t('dataSharing.why')}</p>
      <p className="text-ink-dim">{t('dataSharing.removed')}</p>
      <p className="text-ink-dim">{t('dataSharing.choice')}</p>
      <button
        type="button"
        className="justify-self-start text-sm text-blue-ink underline underline-offset-4"
        onClick={() => void openUrl(WHAT_IS_SENT).catch(pushError)}
      >
        {t('dataSharing.whatIsSent')}
      </button>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button size="lg" aria-disabled={busy || undefined} onClick={() => !busy && onChoose('share')}>
          {t('dataSharing.share')}
        </Button>
        <Button size="lg" aria-disabled={busy || undefined} onClick={() => !busy && onChoose('dontShare')}>
          {t('dataSharing.dontShare')}
        </Button>
      </div>
    </div>
  );
}
