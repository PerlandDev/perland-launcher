import { describe, expect, it } from 'vitest';
import { onlineOffer } from './onlineOffer';

const base = { canFree: false, teams: 0, linked: false, statusPending: false, signedIn: true, accountPending: false, hasFreeServer: false };

describe('onlineOffer', () => {
  it('offers a free server, and a team server not called free', () => {
    expect(onlineOffer({ ...base, canFree: true })).toEqual({ ok: true, free: true });
    expect(onlineOffer({ ...base, teams: 2 })).toEqual({ ok: true, free: false });
  });

  it('names a link to a server before anything about signing in', () => {
    expect(onlineOffer({ ...base, linked: true, signedIn: false })).toEqual({ ok: false, reason: 'linked' });
  });

  it('waits for the account, then says sign in, then an existing free server', () => {
    expect(onlineOffer({ ...base, statusPending: true, signedIn: false })).toEqual({ ok: false, reason: 'checking' });
    expect(onlineOffer({ ...base, accountPending: true })).toEqual({ ok: false, reason: 'checking' });
    expect(onlineOffer({ ...base, signedIn: false })).toEqual({ ok: false, reason: 'signedOut' });
    expect(onlineOffer({ ...base, hasFreeServer: true })).toEqual({ ok: false, reason: 'hasServer' });
    expect(onlineOffer(base)).toEqual({ ok: false, reason: 'unavailable' });
  });
});
