import { useEffect, useState } from 'react';
import { commands } from '../../ipc/commands';
import type { ReceiptView } from '../../ipc/schema';

/** Every 3 s for the first 2 minutes after the buy, then every 10 s, and never past 30 minutes. */
export const POLL_FAST_MS = 3_000;
export const POLL_FAST_FOR_MS = 2 * 60_000;
export const POLL_SLOW_MS = 10_000;
export const POLL_GIVE_UP_MS = 30 * 60_000;

/** A receipt that won't change any more: paid and every command delivered (or given up on), failed or refunded. */
export function receiptSettled(receipt: ReceiptView): boolean {
  if (receipt.status === 'failed' || receipt.status === 'refunded') return true;
  return receipt.status === 'paid' && receipt.deliveries.pending === 0;
}

/** Follows a purchase's receipt while `receiptKey` is set: stops when it settles, when the key goes (the dialog
 *  closed) or after 30 minutes, which `timedOut` reports. A poll that fails is tried again on the same schedule. */
export function useReceiptPoll(receiptKey: string | null): { receipt?: ReceiptView; timedOut: boolean } {
  const [state, setState] = useState<{ key: string | null; receipt?: ReceiptView; timedOut: boolean }>({ key: null, timedOut: false });

  useEffect(() => {
    if (!receiptKey) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();

    const tick = async () => {
      try {
        const receipt = await commands.storeReceipt(receiptKey);
        if (stopped) return;
        setState((s) => ({ key: receiptKey, receipt, timedOut: s.key === receiptKey && s.timedOut }));
        if (receiptSettled(receipt)) return;
      } catch {
        // The next poll tries again; the player still has Open again and Close.
        if (stopped) return;
      }
      const elapsed = Date.now() - started;
      const delay = elapsed < POLL_FAST_FOR_MS ? POLL_FAST_MS : POLL_SLOW_MS;
      if (elapsed + delay >= POLL_GIVE_UP_MS) {
        timer = setTimeout(
          () => {
            if (!stopped) setState((s) => ({ key: receiptKey, receipt: s.key === receiptKey ? s.receipt : undefined, timedOut: true }));
          },
          Math.max(0, POLL_GIVE_UP_MS - elapsed),
        );
        return;
      }
      timer = setTimeout(() => void tick(), delay);
    };
    void tick();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [receiptKey]);

  if (!receiptKey || state.key !== receiptKey) return { timedOut: false };
  return { receipt: state.receipt, timedOut: state.timedOut };
}
