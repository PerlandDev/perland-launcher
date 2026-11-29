import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { createMockBackend } from '../../ipc/mock';
import { inviteOf } from '../../ipc/mockServers';
import type { ServerSiteView } from '../../ipc/schema';
import { navigate, routeSnapshot, useRoute } from '../../state/route';
import { renderWithProviders } from '../../test/render';
import { ServerRoom } from './ServerRoom';
import { SoldBy } from './SoldBy';

const EMBER = inviteOf('M');

function Routed() {
  const route = useRoute();
  return route.name === 'server-room' ? <ServerRoom invite={route.invite} tab={route.tab} packageId={route.packageId} /> : null;
}

function renderStore({ site }: { site?: (s: ServerSiteView) => ServerSiteView } = {}) {
  const backend = createMockBackend();
  const calls: { cmd: string; args: Record<string, unknown> }[] = [];
  const result = renderWithProviders(<Routed />, {
    ipc: async (cmd, args) => {
      calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
      const reply = await backend.handle(cmd, args);
      return cmd === 'server_site' && site && reply ? site(reply as ServerSiteView) : reply;
    },
  });
  return { ...result, backend, calls };
}

describe('Store', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    navigate({ name: 'server-room', invite: EMBER, tab: 'store' });
  });

  it('category keys filter packages', async () => {
    const { user } = renderStore();
    const list = await screen.findByRole('list', { name: 'Packages' });
    expect(list.children).toHaveLength(5);
    const keys = screen.getByRole('group', { name: 'Categories' });
    expect(within(keys).getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'Ranks', 'Cosmetics', 'Boosts']);
    await user.click(within(keys).getByRole('button', { name: 'Cosmetics' }));
    expect(within(keys).getByRole('button', { name: 'Cosmetics' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(keys).getByRole('button', { name: 'Cosmetics' })).toHaveAttribute('data-checked');
    const names = within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['Golden torch', 'Phoenix pet']);
  });

  it('Enter on a package opens its page', async () => {
    const { user } = renderStore();
    const open = await screen.findByRole('button', { name: 'See package: Lava boost' });
    open.focus();
    await user.keyboard('{Enter}');
    expect(routeSnapshot()).toMatchObject({ name: 'server-room', tab: 'store', packageId: 'lava-boost' });
    expect(await screen.findByRole('heading', { name: 'Lava boost', level: 2 })).toBeInTheDocument();
  });

  it('SoldBy names the team and says not Perland, in both languages', async () => {
    const { unmount } = renderWithProviders(<SoldBy team="Ember Team" server="Emberfall" />);
    expect(screen.getByText('Ember Team')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Sold by Ember Team, the team behind Emberfall, not by Perland.');
    unmount();
    await i18n.changeLanguage('es');
    renderWithProviders(<SoldBy team="Ember Team" server="Emberfall" />);
    expect(screen.getByRole('note')).toHaveTextContent('Lo vende Ember Team, el equipo de Emberfall, no Perland.');
  });

  it("SoldBy draws the owner's names as text", () => {
    renderWithProviders(<SoldBy team="<i>Crew</i>" server="Ember" />);
    const team = screen.getByText('<i>Crew</i>');
    expect(team.tagName).toBe('B');
    expect(team.querySelector('i')).toBeNull();
  });

  it('Report this store sends the chosen reason', async () => {
    const { user, calls } = renderStore();
    await user.click(await screen.findByRole('button', { name: 'Report this store' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report this store' });
    await user.click(within(dialog).getByRole('radio', { name: 'It looks like a scam' }));
    await user.type(within(dialog).getByRole('textbox', { name: /What happened/ }), 'Fake prices');
    await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(calls.find((c) => c.cmd === 'store_report')?.args).toEqual({ invite: EMBER, reason: 'scam', note: 'Fake prices' }));
    expect(await within(dialog).findByText(/Thanks/)).toBeInTheDocument();
  });

  it('Buy is the only lit key on the package page', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'store', packageId: 'ember-vip' });
    const { container } = renderStore();
    const buy = await screen.findByRole('button', { name: /Buy for/ });
    expect(buy).toHaveClass('btn-primary');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
    expect(screen.getByText('$4.99')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('not by Perland');
  });

  it("minecraft name defaults to the active account and accepts a friend's", async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'store', packageId: 'lava-boost' });
    const { user, calls, backend } = renderStore();
    const active = backend.state.accounts.accounts.find((a) => a.uuid === backend.state.accounts.active)!.username;
    const name = await screen.findByRole('textbox', { name: 'Minecraft name' });
    await waitFor(() => expect(name).toHaveValue(active));
    await user.clear(name);
    await user.type(name, 'Friend_01');
    await user.click(screen.getByRole('button', { name: /Buy for/ }));
    await waitFor(() =>
      expect(calls.find((c) => c.cmd === 'store_buy')?.args).toEqual({ invite: EMBER, packageId: 'lava-boost', minecraftName: 'Friend_01' }),
    );
  });

  it('a store that sells nothing shows the packages without Buy', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'store', packageId: 'torch' });
    renderStore({ site: (s) => ({ ...s, selling: false }) });
    expect(await screen.findByRole('heading', { name: 'Golden torch', level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buy for/ })).toBeNull();
    expect(screen.getByText("This store isn't selling right now.")).toBeInTheDocument();
  });

  it('owner text is text and dash lines become list items', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'store', packageId: 'ember-vip' });
    renderStore({ site: (s) => ({ ...s, packages: s.packages.map((p) => (p.id === 'ember-vip' ? { ...p, description: '<b>Hot</b>\n- Fly' } : p)) }) });
    const para = await screen.findByText('<b>Hot</b>');
    expect(para.querySelector('b')).toBeNull();
    expect(screen.getByRole('list', { name: 'What you get' })).toHaveTextContent('Fly');
  });
});
