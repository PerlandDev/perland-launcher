import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockBackend, stopMockRuns } from './mock';
import { MOCK_FREE_CREATE_MS } from './mockFree';
import { MOCK_PACK_APPLY_MS } from './mockServerPack';
import { MOCK_SERVER_ID } from './mockServers';
import type { FreeServerCard, InstanceListing, ServerPackApplied, ServerPackView, TeamServerCreated } from './schema';

const owned = (serverPack: 'owned' | 'clean' | 'behind' | 'notEditable' = 'owned') =>
  createMockBackend({ perland: 'signedIn', server: 'online', serverPack });

const view = async (b: ReturnType<typeof owned>) => (await b.handle('server_pack', { id: MOCK_SERVER_ID })) as ServerPackView;

afterEach(() => {
  vi.useRealTimers();
  stopMockRuns();
});

describe('mock server pack', () => {
  it('answers null for a server the player does not run', async () => {
    const b = createMockBackend({ perland: 'signedIn', server: 'online' });
    expect(await b.handle('server_pack', { id: MOCK_SERVER_ID })).toBeNull();
    await expect(b.handle('server_pack_add', { id: MOCK_SERVER_ID, projectId: 'P', versionId: null })).rejects.toMatchObject({
      code: 'manage_forbidden',
    });
  });

  it('seeds a draft with an add, its dependency and a removal', async () => {
    const v = await view(owned());
    expect(v.editable).toBe(true);
    expect(v.waiting.map((w) => [w.op, w.name, w.dependency])).toEqual([
      ['add', 'Create', false],
      ['add', 'Flywheel', true],
      ['remove', 'Waystones', false],
    ]);
    expect(v.onServer.length).toBeGreaterThan(3);
    expect(v.others).toEqual([{ author: 'ana', itemCount: 2 }]);
  });

  it('undo of a mod also drops the dependencies only it needed', async () => {
    const b = owned();
    const create = (await view(b)).waiting[0]!;
    const after = (await b.handle('server_pack_undo', { id: MOCK_SERVER_ID, paths: create.paths })) as ServerPackView;
    expect(after.waiting.map((w) => w.name)).toEqual(['Waystones']);
  });

  it('stages adds and removals, and apply moves them onto the server', async () => {
    vi.useFakeTimers();
    const b = owned('clean');
    let v = (await b.handle('server_pack_add', { id: MOCK_SERVER_ID, projectId: 'LNytGWDc', versionId: null })) as ServerPackView;
    expect(v.waiting).toHaveLength(1);
    const jade = v.onServer.find((m) => m.name === 'Jade')!;
    v = (await b.handle('server_pack_remove', { id: MOCK_SERVER_ID, file: jade.file })) as ServerPackView;
    expect(v.waiting.map((w) => w.op)).toEqual(['add', 'remove']);
    const pending = b.handle('server_pack_apply', { id: MOCK_SERVER_ID, when: 'next_restart', head: v.head }) as Promise<ServerPackApplied>;
    await vi.advanceTimersByTimeAsync(MOCK_PACK_APPLY_MS);
    expect(await pending).toEqual({ result: 'pending' });
    v = await view(b);
    expect(v.waiting).toEqual([]);
    expect(v.onServer.some((m) => m.name === 'Jade')).toBe(false);
    await expect(b.handle('server_pack_apply', { id: MOCK_SERVER_ID, when: 'now' })).rejects.toMatchObject({ code: 'pack_draft_empty' });
  });

  it('a draft behind the server is brought up to date before it applies', async () => {
    const b = owned('behind');
    await expect(b.handle('server_pack_apply', { id: MOCK_SERVER_ID, when: 'now' })).rejects.toMatchObject({ code: 'pack_draft_changed' });
    expect(((await b.handle('server_pack_catch_up', { id: MOCK_SERVER_ID })) as ServerPackView).behind).toBe(false);
  });

  it('a server whose modpack cannot be edited says so', async () => {
    const v = await view(owned('notEditable'));
    expect(v.editable).toBe(false);
    expect(v.onServer).toEqual([]);
  });

  it('friends_create links the instance it was made from', async () => {
    vi.useFakeTimers();
    const b = createMockBackend({ perland: 'signedIn', free: 'none' });
    const pending = b.handle('friends_create', { id: 'cozy-pack', name: 'Cozy', settings: null, language: 'en' }) as Promise<FreeServerCard>;
    await vi.advanceTimersByTimeAsync(MOCK_FREE_CREATE_MS);
    const card = await pending;
    expect(card.instance).toBe('cozy-pack');
    const listing = (await b.handle('instances_list')) as InstanceListing;
    const cozy = listing.instances.find((i) => i.id === 'cozy-pack')!;
    expect(cozy.source.kind).toBe('perland');
    expect(cozy.server?.manage).not.toBeNull();
    // The player made the server, so its modpack installs without the trust prompt.
    expect(cozy.serverTrust).toBeDefined();
    expect(((await b.handle('server_pack', { id: 'cozy-pack' })) as ServerPackView).editable).toBe(true);
  });

  it('team_create_from_instance turns the invite on and links the instance', async () => {
    const b = createMockBackend({ perland: 'signedIn', teams: 'some' });
    const made = (await b.handle('team_create_from_instance', {
      request: { tenantId: 't-builders', id: 'creative-flat', name: 'Amigos', memoryGb: 4, settings: null },
    })) as TeamServerCreated;
    expect(made.instanceId).toBe('creative-flat');
    expect(made.invite).toMatch(/^https:\/\/play\.example\.com\//);
    const listing = (await b.handle('instances_list')) as InstanceListing;
    expect(listing.instances.find((i) => i.id === 'creative-flat')?.server?.manage).toEqual({ tenantId: 't-builders', stack: 'Amigos' });
  });
});
