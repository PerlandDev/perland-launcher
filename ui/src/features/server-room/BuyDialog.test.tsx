import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { createMockBackend } from '../../ipc/mock';
import { inviteOf } from '../../ipc/mockServers';
import type { ReceiptView, ServerSiteView } from '../../ipc/schema';
import { renderWithProviders } from '../../test/render';
import { BuyDialog } from './BuyDialog';

const EMBER = inviteOf('M');
const PENDING: ReceiptView = { packageName: 'Blaze rank', playerName: 'Steve', status: 'pending', deliveries: { pending: 3, done: 0, failed: 0 } };
const PAID: ReceiptView = { packageName: 'Blaze rank', playerName: 'Steve', status: 'paid', deliveries: { pending: 0, done: 3, failed: 0 } };

let site: ServerSiteView;

function Harness({ onPlay }: { onPlay: () => void }) {
  const [key, setKey] = useState<string | null>('mock-receipt-1');
  return <BuyDialog receiptKey={key} site={site} packageId="blaze" onClose={() => setKey(null)} onPlay={onPlay} onPurchases={() => undefined} />;
}

function renderDialog(receipt: () => ReceiptView = () => PENDING) {
  const calls: string[] = [];
  const onPlay = vi.fn();
  renderWithProviders(<Harness onPlay={onPlay} />, {
    ipc: (cmd) => {
      calls.push(cmd);
      if (cmd === 'store_receipt') return receipt();
      return null;
    },
  });
  const count = (cmd: string) => calls.filter((c) => c === cmd).length;
  return { calls, count, onPlay };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('BuyDialog', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    const backend = createMockBackend();
    site = (await backend.handle('server_site', { invite: EMBER })) as ServerSiteView;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls every 3 s for 2 minutes then every 10 s', async () => {
    const { count } = renderDialog();
    await advance(0);
    expect(count('store_receipt')).toBe(1);
    await advance(3000);
    expect(count('store_receipt')).toBe(2);
    await advance(117_000);
    // 0, 3, 6 … 120 s.
    expect(count('store_receipt')).toBe(41);
    await advance(3000);
    expect(count('store_receipt')).toBe(41);
    await advance(7000);
    expect(count('store_receipt')).toBe(42);
    await advance(10_000);
    expect(count('store_receipt')).toBe(43);
  });

  it('stops polling when the dialog closes', async () => {
    const { count } = renderDialog();
    await advance(0);
    expect(screen.getByText('Waiting for your payment')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "I'm not paying now" }));
    await advance(0);
    expect(count('store_forget')).toBe(1);
    const before = count('store_receipt');
    await advance(60_000);
    expect(count('store_receipt')).toBe(before);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stops after 30 minutes and says so', async () => {
    const { count } = renderDialog();
    await advance(30 * 60_000);
    expect(screen.getByText(/We stopped checking/)).toBeInTheDocument();
    const before = count('store_receipt');
    await advance(10 * 60_000);
    expect(count('store_receipt')).toBe(before);
  });

  it('paid turns into the receipt with Play lit', async () => {
    let polls = 0;
    const { count, onPlay } = renderDialog(() => (++polls > 1 ? PAID : PENDING));
    await advance(3000);
    expect(screen.getByRole('heading', { name: 'Paid. Blaze rank is yours' })).toBeInTheDocument();
    const play = screen.getByRole('button', { name: 'Play Emberfall' });
    expect(play).toHaveClass('btn-primary');
    // The receipt's only lit key.
    expect(document.querySelectorAll('dialog .btn-primary')).toHaveLength(1);
    expect(screen.getByText('Delivered to the server (3 of 3)')).toBeInTheDocument();
    const stopped = count('store_receipt');
    await advance(30_000);
    expect(count('store_receipt')).toBe(stopped);
    fireEvent.click(play);
    expect(onPlay).toHaveBeenCalled();
  });

  it('failed delivery is info, not a fault', async () => {
    renderDialog(() => ({ ...PAID, deliveries: { pending: 0, done: 2, failed: 1 } }));
    await advance(0);
    const line = screen.getByText(/didn't reach the server yet/);
    expect(line.closest('p')).toHaveClass('text-blue-ink');
    expect(document.querySelector('dialog .text-coral, dialog [class*="coral"]')).toBeNull();
  });

  it('focus starts on the heading', async () => {
    renderDialog();
    await advance(0);
    expect(screen.getByRole('heading', { name: 'Finish paying in your browser' })).toHaveFocus();
  });
});
