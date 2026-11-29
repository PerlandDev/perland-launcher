import { describe, expect, it } from 'vitest';
import { createMockBackend } from './mock';
import { inviteOf } from './mockServers';
import * as s from './schema';

describe('mock store', () => {
  it('answers Emberfall with a launcher site and Greenhollow with a plain store', async () => {
    const backend = createMockBackend();
    const ember = s.serverSiteView.parse(await backend.handle('server_site', { invite: inviteOf('M') }));
    expect(ember.launcher).toBe(true);
    expect(ember.room).toBe('nether');
    const green = s.serverSiteView.parse(await backend.handle('server_site', { invite: inviteOf('N') }));
    expect(green.launcher).toBe(false);
    expect(green.selling).toBe(true);
    expect(await backend.handle('server_site', { invite: inviteOf('A') })).toBeNull();
  });

  it('follows a checkout from pending to paid and forgets it', async () => {
    const backend = createMockBackend();
    const { receiptKey } = s.buyStarted.parse(
      await backend.handle('store_buy', { invite: inviteOf('M'), packageId: 'torch', minecraftName: 'Steve' }),
    );
    const poll = async () => s.receiptView.parse(await backend.handle('store_receipt', { receiptKey })).status;
    expect([await poll(), await poll(), await poll()]).toEqual(['pending', 'pending', 'paid']);
    await backend.handle('store_forget', { receiptKey });
    await expect(backend.handle('store_receipt', { receiptKey })).rejects.toMatchObject({ code: 'store_receipt_gone' });
  });

  it('lists purchases and cancels a subscription once', async () => {
    const backend = createMockBackend();
    const list = s.purchaseViews.parse(await backend.handle('my_purchases', {}));
    const sub = list.find((p) => p.cancelable)!;
    await backend.handle('cancel_purchase', { id: sub.id });
    await expect(backend.handle('cancel_purchase', { id: sub.id })).rejects.toMatchObject({ code: 'store_not_cancelable' });
  });
});
