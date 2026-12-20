import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { clearToasts, toastsSnapshot } from '../../state/toasts';
import { renderWithProviders } from '../../test/render';
import { ApplyDialog } from './ApplyDialog';
import { stopMockRuns } from '../../ipc/mock';
import { MOCK_SERVER_ID } from '../../ipc/mockServers';
import { routeSnapshot } from '../../state/route';
import { renderApp, sent } from '../../test/backend';
import { Browse } from '../browse/Browse';
import { Mods } from './Mods';

afterEach(() => {
  stopMockRuns();
  clearToasts();
});

const owned = { perland: 'signedIn' as const, server: 'online' as const, serverPack: 'owned' as const };

it("lists what waits for the player's server, what it runs and what stays on this computer", async () => {
  renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  expect(await screen.findByText('3 changes are waiting for survival.')).toBeInTheDocument();
  const waiting = screen.getByRole('region', { name: 'Waiting to apply' });
  expect(within(waiting).getByText('Create')).toBeInTheDocument();
  expect(within(waiting).getByText(/^Needed by Create/)).toBeInTheDocument();
  // A dependency leaves with the mod that needed it: no Undo of its own.
  expect(within(waiting).queryByRole('button', { name: 'Undo Flywheel' })).not.toBeInTheDocument();
  const server = screen.getByRole('region', { name: 'On the server' });
  expect(within(server).getByText('Jade')).toBeInTheDocument();
  // Waystones is on its way out, so it shows under Waiting to apply only.
  expect(within(server).queryByText('Waystones')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Only on your computer' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'From the pack' })).not.toBeInTheDocument();
  expect(screen.getByText('ana also has 2 changes waiting.')).toBeInTheDocument();
});

it('undoes, removes and applies at the next restart', async () => {
  const { user, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  await user.click(await screen.findByRole('button', { name: 'Undo Create' }));
  expect(sent(calls, 'server_pack_undo')).toEqual([{ id: MOCK_SERVER_ID, paths: ['mods/create.pw.toml'] }]);
  expect(await screen.findByText('1 change is waiting for survival.')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Remove Jade from the server' }));
  expect(sent(calls, 'server_pack_remove')).toEqual([{ id: MOCK_SERVER_ID, file: 'mods/jade.pw.toml' }]);
  expect(await screen.findByText('2 changes are waiting for survival.')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Apply to server…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Apply 2 changes to survival?' });
  expect(within(dialog).getByRole('radio', { name: /At its next start/ })).toBeChecked();
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
  expect(await screen.findByText(/Mods you add here go to survival when you apply them/, {}, { timeout: 3000 })).toBeInTheDocument();
  expect(sent(calls, 'server_pack_apply')).toEqual([{ id: MOCK_SERVER_ID, when: 'next_restart', head: 'h-5' }]);
  expect(toastsSnapshot().map((toast) => toast.notice?.title)).toEqual(['Saved. survival uses them at its next start.']);
});

it('offers Now only while the server runs', () => {
  const view = { editable: true, tenantId: 't', stack: 's', waiting: [], onServer: [], others: [], warnings: [], behind: false, stale: false, undeployed: false, head: null };
  const { unmount } = renderWithProviders(<ApplyDialog id="x" view={view} server="s" status="sleeping" onClose={() => {}} />);
  expect(screen.queryByRole('radio', { name: /^Now/ })).not.toBeInTheDocument();
  unmount();
  renderWithProviders(<ApplyDialog id="x" view={view} server="s" status="online" onClose={() => {}} />);
  expect(screen.getByRole('radio', { name: /^Now/ })).toBeInTheDocument();
});

it('brings a draft the server moved under up to date', async () => {
  const { user, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, { ...owned, serverPack: 'behind' });
  await user.click(await screen.findByRole('button', { name: 'Bring up to date' }));
  expect(sent(calls, 'server_pack_catch_up')).toEqual([{ id: MOCK_SERVER_ID }]);
  expect(await screen.findByRole('button', { name: 'Apply to server…' })).toBeInTheDocument();
});

it('says mods stay local when the server modpack cannot be edited', async () => {
  renderApp(<Mods id={MOCK_SERVER_ID} />, { ...owned, serverPack: 'notEditable' });
  expect(await screen.findByText(/runs its modpack as published/)).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'On the server' })).not.toBeInTheDocument();
});

it("leaves a server the player doesn't run as it was", async () => {
  renderApp(<Mods id={MOCK_SERVER_ID} />, { perland: 'signedIn', server: 'online' });
  expect(await screen.findByRole('heading', { name: 'Mods & packs' })).toBeInTheDocument();
  await screen.findByText(/No mods|Nothing yet|Your additions/).catch(() => null);
  expect(screen.queryByText(/waiting for/)).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'On the server' })).not.toBeInTheDocument();
});

it("adds a mod the server runs to the server's modpack from Browse", async () => {
  const { user, calls } = renderApp(
    <Browse route={{ name: 'browse', kind: 'mod', instance: MOCK_SERVER_ID, project: 'supplementaries' }} />,
    { ...owned, serverPack: 'clean' },
  );
  await user.click(await screen.findByRole('button', { name: 'Add to server' }));
  expect(sent(calls, 'server_pack_add')).toEqual([{ id: MOCK_SERVER_ID, projectId: 'fFEIiSDQ', versionId: 'fFEIiSDQ-v1' }]);
  expect(await screen.findByText('Waiting to apply on survival')).toBeInTheDocument();
  const notice = toastsSnapshot().at(-1)?.notice;
  expect(notice?.title).toBe('Supplementaries waits to be applied');
  notice?.action?.run();
  expect(routeSnapshot()).toEqual({ name: 'mods', id: MOCK_SERVER_ID });
});

it('keeps a client-only mod on this computer', async () => {
  renderApp(<Browse route={{ name: 'browse', kind: 'mod', instance: MOCK_SERVER_ID, project: 'sodium' }} />, { ...owned, serverPack: 'clean' });
  expect(await screen.findByText('This mod only runs on your computer, so it stays here.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add to server' })).not.toBeInTheDocument();
});

it('a result row on an owned server opens the project instead of installing', async () => {
  const { user, calls } = renderApp(<Browse route={{ name: 'browse', kind: 'mod', instance: MOCK_SERVER_ID }} />, { ...owned, serverPack: 'clean' });
  const row = (await screen.findAllByRole('button', { name: 'Add…' }))[0]!;
  await user.click(row);
  expect(sent(calls, 'browse_plan')).toEqual([]);
  expect(routeSnapshot()).toMatchObject({ name: 'browse', instance: MOCK_SERVER_ID, project: expect.any(String) });
});

const failure = (code: string) => ({ category: 'network', code, message: code, fix: null, detail: null, params: {} });

it('sends saved changes again when the last deploy failed', async () => {
  const { user, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, { ...owned, serverPack: 'undeployed' });
  expect(await screen.findByText("Your last changes are saved, but survival hasn't taken them yet.")).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Apply to server…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Send your saved changes to survival?' });
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
  await waitFor(() => expect(sent(calls, 'server_pack_apply')).toHaveLength(1), { timeout: 3000 });
  expect(await screen.findByText(/Mods you add here go to survival/, {}, { timeout: 3000 })).toBeInTheDocument();
});

it('says when the server modpack could not be read, and tries again', async () => {
  const { user, backend } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  const handle = backend.handle;
  let fail = true;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'server_pack' && fail ? Promise.reject(failure('host_unreachable')) : handle(cmd, args),
  );
  expect(await screen.findByText("Couldn't read survival's modpack. Mods you add now stay on this computer.")).toBeInTheDocument();
  fail = false;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('3 changes are waiting for survival.')).toBeInTheDocument();
});

it('offers Perland when the change needs a look there', async () => {
  const { user, backend, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'server_pack_apply' ? Promise.reject(failure('pack_held')) : handle(cmd, args),
  );
  await user.click(await screen.findByRole('button', { name: 'Apply to server…' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
  await user.click(await within(dialog).findByRole('button', { name: 'Open in Perland' }));
  expect(sent(calls, 'manage_open_panel')).toEqual([{ tenantId: 't-builders', stack: 'survival' }]);
});

it('applies once however fast Apply is pressed', async () => {
  const { user, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  await user.click(await screen.findByRole('button', { name: 'Apply to server…' }));
  const apply = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Apply' });
  await user.dblClick(apply);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 });
  expect(sent(calls, 'server_pack_apply')).toHaveLength(1);
});

it("holds Browse's install until it knows whether the mod goes to the server", async () => {
  const { backend } = renderApp(
    <Browse route={{ name: 'browse', kind: 'mod', instance: MOCK_SERVER_ID, project: 'supplementaries' }} />,
    { ...owned, serverPack: 'clean' },
  );
  const handle = backend.handle;
  const held: (() => void)[] = [];
  let holding = true;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'server_pack' && holding ? new Promise((resolve) => held.push(() => resolve(handle(cmd, args)))) : handle(cmd, args),
  );
  expect(await screen.findByRole('button', { name: 'Install' })).toBeDisabled();
  holding = false;
  held.forEach((release) => release());
  expect(await screen.findByRole('button', { name: 'Add to server' })).toBeInTheDocument();
});

it("doesn't read the server's modpack again for each page of Browse results", async () => {
  const { user, calls } = renderApp(<Browse route={{ name: 'browse', kind: 'mod', instance: MOCK_SERVER_ID }} />, {
    ...owned,
    serverPack: 'clean',
  });
  const first = (await screen.findAllByRole('button', { name: 'Add…' })).length;
  await waitFor(() => expect(sent(calls, 'server_pack').length).toBeGreaterThan(0));
  const reads = sent(calls, 'server_pack').length;
  // The next page mounts more rows: they share what was read.
  await user.click(screen.getByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Add…' }).length).toBeGreaterThan(first));
  expect(sent(calls, 'server_pack')).toHaveLength(reads);
});

it("refuses to apply changes the player hasn't seen", async () => {
  const { user, backend, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  await user.click(await screen.findByRole('button', { name: 'Apply to server…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Apply 3 changes to survival?' });
  // Meanwhile the panel adds a mod to the same draft.
  await backend.handle('server_pack_add', { id: MOCK_SERVER_ID, projectId: 'fFEIiSDQ', versionId: null });
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
  expect(await within(dialog).findByText(/the changes waiting for it changed meanwhile/)).toBeInTheDocument();
  expect(sent(calls, 'server_pack_apply')).toEqual([{ id: MOCK_SERVER_ID, when: 'next_restart', head: 'h-3' }]);
  expect(await screen.findByText('4 changes are waiting for survival.')).toBeInTheDocument();
});

it('sends a draft the server moved away from to Perland', async () => {
  const { user, calls } = renderApp(<Mods id={MOCK_SERVER_ID} />, { ...owned, serverPack: 'stale' });
  expect(await screen.findByText(/survival now uses a different version of its modpack/)).toBeInTheDocument();
  // Every write is refused on such a draft: no Undo, no Apply.
  expect(screen.queryByRole('button', { name: 'Undo Create' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Apply to server…' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Open in Perland' }));
  expect(sent(calls, 'manage_open_panel')).toEqual([{ tenantId: 't-builders', stack: 'survival' }]);
});

it('says which row is at work when the Engine takes a moment, and only then', async () => {
  const { user, backend } = renderApp(<Mods id={MOCK_SERVER_ID} />, owned);
  // The Engine holds its answer until released.
  const handle = backend.handle;
  let release = () => {};
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) =>
    cmd === 'server_pack_remove' ? new Promise((resolve) => (release = () => resolve(handle(cmd, args)))) : handle(cmd, args),
  );
  await user.click(await screen.findByRole('button', { name: 'Remove Jade from the server' }));
  // At once, nothing yet: an answer that comes quickly changes the row with no busy state between.
  expect(screen.queryByRole('status', { name: 'Removing…' })).toBeNull();
  expect(await screen.findByText('Removing…')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove Jade from the server' })).toBeNull();
  await act(async () => release());
  await waitFor(() => expect(screen.queryByText('Removing…')).toBeNull());
});
