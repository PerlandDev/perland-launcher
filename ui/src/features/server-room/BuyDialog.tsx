import { Fragment, useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import type { ReceiptView, ServerSiteView } from '../../ipc/schema';
import { pushError } from '../../state/toasts';
import { Button } from '../../ui/Button';
import { Check, InfoBox, Lock } from '../../ui/Icon';
import { formatPrice } from './price';
import { SoldBy } from './SoldBy';
import { useReceiptPoll } from './useReceiptPoll';

/** Owner and player names go into a translation as text nodes, bold, never read as markup: `{{a}}` in the
 *  translation is filled with a marker the text is split on. */
function withNames(text: (marks: Record<string, string>) => string, names: Record<string, string>): ReactNode[] {
  const marks = Object.fromEntries(Object.keys(names).map((k) => [k, `\u2063${k}\u2063`]));
  return text(marks)
    .split(/(\u2063[a-z]+\u2063)/)
    .map((part, i) => {
      const key = /^\u2063([a-z]+)\u2063$/.exec(part)?.[1];
      return key !== undefined && key in names ? <b key={i}>{names[key]}</b> : <Fragment key={i}>{part}</Fragment>;
    });
}

type Phase = 'waiting' | 'delivering' | 'done' | 'failed' | 'refunded';

function phaseOf(receipt: ReceiptView | undefined): Phase {
  if (!receipt) return 'waiting';
  if (receipt.status === 'failed') return 'failed';
  if (receipt.status === 'refunded') return 'refunded';
  if (receipt.status === 'paid') return receipt.deliveries.pending > 0 ? 'delivering' : 'done';
  return 'waiting';
}

/** After Buy: Stripe's page is open in the browser and this follows the receipt until it's paid and delivered
 *  (spec 2026-11-29, C4/C5). Closing it forgets the receipt and stops following; the purchase itself goes on. */
export function BuyDialog({
  receiptKey,
  site,
  packageId,
  onClose,
  onPlay,
  onPurchases,
}: {
  receiptKey: string | null;
  site: ServerSiteView;
  packageId: string | null;
  onClose: () => void;
  /** Plays the server's instance, or adds it: the receipt's one lit key. */
  onPlay: () => void;
  onPurchases: () => void;
}) {
  if (!receiptKey) return null;
  return <Open key={receiptKey} receiptKey={receiptKey} site={site} packageId={packageId} onClose={onClose} onPlay={onPlay} onPurchases={onPurchases} />;
}

function Open({
  receiptKey,
  site,
  packageId,
  onClose,
  onPlay,
  onPurchases,
}: {
  receiptKey: string;
  site: ServerSiteView;
  packageId: string | null;
  onClose: () => void;
  onPlay: () => void;
  onPurchases: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { receipt, timedOut } = useReceiptPoll(receiptKey);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const phase = phaseOf(receipt);
  const pkg = site.packages.find((p) => p.id === packageId);
  const packageName = receipt?.packageName ?? pkg?.name ?? '';
  const price = pkg ? formatPrice(pkg.priceMinor, pkg.currency, i18n.language, pkg.kind, pkg.interval, pkg.durationDays) : null;

  // The key the player pressed to get here (Buy): focus goes back to it when the dialog goes.
  const opener = useRef<Element | null>(null);
  // Set while an unmount waits to forget the receipt; a remount of the same dialog (StrictMode) takes it back.
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const el = dialog.current;
    opener.current ??= document.activeElement;
    if (el && !el.open) el.showModal();
  }, []);
  // However the dialog goes (Close, Esc, Play, See my purchases, or the Room closing under it: Alt+Left, a route
  // change), the launcher forgets the receipt, once. That's its own bookkeeping; the payment on Stripe is untouched.
  useEffect(() => {
    clearTimeout(leaving.current);
    leaving.current = undefined;
    return () => {
      leaving.current = setTimeout(() => {
        void commands.storeForget(receiptKey).catch(() => undefined);
        const back = opener.current;
        if (back instanceof HTMLElement && back.isConnected) back.focus();
      }, 0);
    };
  }, [receiptKey]);
  // The heading names where the purchase is; it takes focus when the dialog opens and each time it changes.
  useEffect(() => {
    heading.current?.focus();
  }, [phase]);

  // Each way out unmounts the dialog, which forgets the receipt (above).
  const close = onClose;
  const openAgain = () => void commands.storeReopen(receiptKey).catch(pushError);

  const total = receipt ? receipt.deliveries.pending + receipt.deliveries.done + receipt.deliveries.failed : 0;
  const failedLine =
    receipt && receipt.deliveries.failed > 0 ? (
      <p className="buy-info text-blue-ink">
        <InfoBox className="buy-info-icon" aria-hidden />
        <span>{t('serverRoom.buy.deliveryFailed', { count: receipt.deliveries.failed, total })}</span>
      </p>
    ) : null;

  let title: string;
  let body: ReactNode;
  let actions: ReactNode;
  if (phase === 'done' && receipt) {
    title = t('serverRoom.buy.paidTitle', { package: packageName });
    body = (
      <>
        <p>{withNames((m) => t('serverRoom.buy.paidBody', { ...m, team: site.team, package: packageName, server: site.name }), { player: receipt.playerName })}</p>
        <ul className="buy-steps">
          <Step state="done">{price ? t('serverRoom.buy.paidLine', { price }) : t('serverRoom.buy.paidPlain')}</Step>
          <Step state="done">{t('serverRoom.buy.delivered', { done: receipt.deliveries.done, total })}</Step>
        </ul>
        {failedLine}
        <p className="text-sm text-ink-dim">{t('serverRoom.buy.receiptNote')}</p>
      </>
    );
    actions = (
      <>
        <Button onClick={onPurchases}>{t('serverRoom.buy.purchases')}</Button>
        <Button variant="primary" onClick={onPlay}>
          {t('serverRoom.buy.play', { server: site.name })}
        </Button>
      </>
    );
  } else if (phase === 'failed' || phase === 'refunded') {
    title = t(phase === 'failed' ? 'serverRoom.buy.failedTitle' : 'serverRoom.buy.refundedTitle');
    body = <p>{t(phase === 'failed' ? 'serverRoom.buy.failedBody' : 'serverRoom.buy.refundedBody')}</p>;
    actions = <Button onClick={close}>{t('serverRoom.buy.close')}</Button>;
  } else {
    title = t('serverRoom.buy.waitingTitle');
    const player = receipt?.playerName;
    const names: Record<string, string> = { package: packageName, ...(player ? { player } : {}) };
    const key = player ? (price ? 'waitingBody' : 'waitingBodyNoPrice') : price ? 'waitingBodyNoName' : 'waitingBodyPlain';
    body = (
      <>
        <p>{withNames((m) => t(`serverRoom.buy.${key}`, { ...m, price }), names)}</p>
        <ul className="buy-steps">
          <Step state="done">{t('serverRoom.buy.stepOpened')}</Step>
          <Step state={phase === 'waiting' ? 'current' : 'done'}>{t('serverRoom.buy.stepWaiting')}</Step>
          <Step state={phase === 'delivering' ? 'current' : 'next'}>{t('serverRoom.buy.stepDelivering')}</Step>
        </ul>
        {failedLine}
        {timedOut ? (
          <p className="buy-info text-blue-ink" role="status">
            <InfoBox className="buy-info-icon" aria-hidden />
            <span>{t('serverRoom.buy.timedOut')}</span>
          </p>
        ) : (
          phase === 'waiting' && (
            <div className="well buy-checkout">
              <Lock className="buy-checkout-lock" aria-hidden />
              <span className="font-mono">checkout.stripe.com</span>
              <button type="button" className="text-sm text-blue-ink underline underline-offset-4" onClick={openAgain}>
                {t('serverRoom.buy.openAgain')}
              </button>
            </div>
          )
        )}
        <SoldBy team={site.team} server={site.name} />
      </>
    );
    actions = (
      <Button variant="ghost" onClick={close}>
        {phase === 'waiting' && !timedOut ? t('serverRoom.buy.notNow') : t('serverRoom.buy.close')}
      </Button>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="dialog buy-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="buy-head">
        {phase === 'done' && <Check className="buy-head-check" aria-hidden />}
        <h2 ref={heading} id={titleId} tabIndex={-1} className="buy-title font-display">
          {title}
        </h2>
      </div>
      <div className="buy-body" aria-live="polite">
        {body}
      </div>
      <div className="dialog-actions buy-actions">{actions}</div>
    </dialog>
  );
}

function Step({ state, children }: { state: 'done' | 'current' | 'next'; children: ReactNode }) {
  return (
    <li className="buy-step" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
      {state === 'done' ? <Check className="buy-step-check" aria-hidden /> : <i className="buy-step-mark" aria-hidden />}
      <span>{children}</span>
    </li>
  );
}
