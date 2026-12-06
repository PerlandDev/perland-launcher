import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { describeError, isLauncherError, supportText } from '../ipc/errors';
import { dismissToast, useToasts, type Toast } from '../state/toasts';
import { Button } from './Button';
import { copyText } from './copyText';
import { Check, Close, Copy, InfoBox, WarningDiamond } from './Icon';

/** How long a notice stays. An error stays until it is dismissed: its fix may ask the player to copy its details. */
const NOTICE_MS = 8000;

function ToastItem({ toast }: { toast: Toast }) {
  const { t, i18n } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);
  const notice = toast.notice;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => dismissToast(toast.id), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [toast.id, notice]);
  const text = notice ? { message: notice.title, fix: notice.body ?? null, detail: null } : describeError(i18n, toast.error);
  const code = isLauncherError(toast.error) ? toast.error.code : null;
  const copyDetails = () => void copyText(supportText([text.message, text.fix ?? '', code ? `code: ${code}` : '', text.detail ?? ''].filter(Boolean)));
  return (
    <li className="panel flex items-start gap-3 p-4 shadow-[0_6px_0_var(--color-dirt-deep)]">
      {notice?.tone === 'info' ? (
        <InfoBox className="mt-0.5 h-5 w-5 flex-none text-blue-ink" aria-hidden />
      ) : notice ? (
        <Check className="mt-0.5 h-5 w-5 flex-none text-lime" aria-hidden />
      ) : (
        <WarningDiamond className="mt-0.5 h-5 w-5 flex-none text-coral" aria-hidden />
      )}
      <div className="grid flex-1 gap-0.5">
        <p className="font-semibold">{text.message}</p>
        {text.fix && <p className="text-sm text-ink-dim">{text.fix}</p>}
        {text.detail && (
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="ghost" aria-expanded={showDetails} onClick={() => setShowDetails((v) => !v)}>
              {showDetails ? t('common.hideDetails') : t('common.details')}
            </Button>
            <Button variant="ghost" icon={<Copy />} onClick={copyDetails}>
              {t('common.copyDetails')}
            </Button>
          </div>
        )}
        {showDetails && text.detail && (
          <pre className="selectable mt-1 max-h-48 overflow-auto rounded bg-ground p-3 font-mono text-sm whitespace-pre-wrap text-ink-dim">
            {text.detail}
          </pre>
        )}
        {notice?.action && (
          <div className="pt-2">
            <Button
              onClick={() => {
                notice.action?.run();
                dismissToast(toast.id);
              }}
            >
              {notice.action.label}
            </Button>
          </div>
        )}
      </div>
      <Button variant="ghost" size="icon" aria-label={t('common.dismiss')} icon={<Close />} onClick={() => dismissToast(toast.id)} />
    </li>
  );
}

export function Toasts() {
  const toasts = useToasts();
  return (
    <ol role="status" aria-live="polite" className="pointer-events-auto fixed right-4 bottom-4 z-40 grid w-[24rem] gap-3">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ol>
  );
}
