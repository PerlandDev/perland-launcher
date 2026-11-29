import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { marqueeScene } from '../../art/marqueeScene';
import { createMockBackend } from '../../ipc/mock';
import { inviteOf } from '../../ipc/mockServers';
import type { ServerSiteView } from '../../ipc/schema';
import { navigate, routeSnapshot, useRoute } from '../../state/route';
import { renderApp } from '../../test/backend';
import { renderWithProviders } from '../../test/render';
import { roomPalette, roomStyle, serverColour } from './roomTheme';
import { ServerRoom } from './ServerRoom';

const EMBER = inviteOf('M');
const GREEN = inviteOf('N');

/** The Room as the app draws it: on the route's tab. */
function Routed({ invite }: { invite: string }) {
  const route = useRoute();
  return <ServerRoom invite={invite} tab={route.name === 'server-room' ? route.tab : 'home'} />;
}

/** Render the Room against the mock backend, with `site` changing what `server_site` answers. */
function renderRoom(invite: string, { site, serverRooms }: { site?: (s: ServerSiteView) => ServerSiteView; serverRooms?: boolean } = {}) {
  const backend = createMockBackend({ serverRooms });
  const result = renderWithProviders(<Routed invite={invite} />, {
    ipc: async (cmd, args) => {
      const reply = await backend.handle(cmd, args);
      return cmd === 'server_site' && site && reply ? site(reply as ServerSiteView) : reply;
    },
  });
  return { ...result, backend };
}

describe('ServerRoom', () => {
  beforeEach(() => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    delete document.documentElement.dataset.room;
  });

  it('renders the four tabs as a tablist with arrow keys', async () => {
    const { user } = renderRoom(EMBER);
    const list = await screen.findByRole('tablist');
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Home', 'Store', 'Events & news', 'Community']);
    tabs[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(routeSnapshot()).toMatchObject({ name: 'server-room', invite: EMBER, tab: 'store' });
    expect(document.activeElement).toBe(tabs[1]);
    await user.keyboard('{End}');
    expect(routeSnapshot()).toMatchObject({ tab: 'community' });
    await user.keyboard('{ArrowRight}');
    expect(routeSnapshot()).toMatchObject({ tab: 'home' });
    await user.keyboard('{ArrowLeft}');
    expect(routeSnapshot()).toMatchObject({ tab: 'community' });
  });

  it('the selected tab has aria-selected and the lime lamp class', async () => {
    renderRoom(EMBER);
    const home = await screen.findByRole('tab', { name: 'Home' });
    expect(home).toHaveAttribute('aria-selected', 'true');
    expect(home).toHaveClass('seg');
    expect(home).toHaveAttribute('data-checked');
    expect(home).toHaveAttribute('tabindex', '0');
    const store = screen.getByRole('tab', { name: 'Store' });
    expect(store).toHaveAttribute('aria-selected', 'false');
    expect(store).not.toHaveAttribute('data-checked');
    expect(store).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', home.id);
  });

  it('owner text is rendered as text', async () => {
    renderRoom(EMBER, { site: (s) => ({ ...s, page: { ...s.page, tagline: '<b>x</b>' } }) });
    const tagline = await screen.findByText('<b>x</b>');
    expect(tagline.querySelector('b')).toBeNull();
    expect(tagline).toHaveAttribute('lang', 'en');
  });

  it('ServerRoom shows the plain page when the site is gone', async () => {
    const backend = createMockBackend();
    // Greenhollow is joined, so its plain page has an instance to show.
    await backend.handle('join_add', { link: GREEN });
    renderWithProviders(<ServerRoom invite={GREEN} tab="home" />, { ipc: (cmd, args) => backend.handle(cmd, args) });
    expect(await screen.findByRole('heading', { name: 'Greenhollow', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status', { name: /Server status/ })).toBeInTheDocument());
    // The joined server's own plates (ServerPanel), not the way to add it.
    expect(screen.queryByRole('button', { name: 'Add server' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy server address' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it("title bar keeps the player's room", async () => {
    document.documentElement.dataset.theme = 'laminate';
    renderRoom(EMBER);
    const region = await screen.findByRole('region', { name: 'Emberfall' });
    expect(region).toHaveAttribute('data-room', 'nether');
    expect(region).toHaveAttribute('data-room-area');
    expect(region.style.getPropertyValue('--srv')).toMatch(/^#[0-9a-f]{6}$/);
    expect(document.documentElement.dataset.theme).toBe('laminate');
    expect(document.documentElement.dataset.room).toBeUndefined();
  });

  it('Alt+Left goes back to Servers', async () => {
    const { user } = renderRoom(EMBER);
    await screen.findByRole('tablist');
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(routeSnapshot()).toEqual({ name: 'servers' });
  });

  it("Use my theme everywhere keeps the player's room", async () => {
    renderRoom(EMBER, { serverRooms: false });
    const region = await screen.findByRole('region', { name: 'Emberfall' });
    await waitFor(() => expect(region).not.toHaveAttribute('data-room'));
    // The server's colour still marks its molding, stepped against the player's room.
    expect(region.style.getPropertyValue('--srv')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('no banner paints the generated landscape in the room palette', async () => {
    document.documentElement.dataset.theme = 'laminate';
    const { container } = renderRoom(EMBER);
    await screen.findByRole('region', { name: 'Emberfall' });
    const header = container.querySelector('.room-head')!;
    expect(header.querySelector('.marquee-banner')).toBeNull();
    const srv = serverColour('#ff7a3d', 'nether');
    const sky = marqueeScene(EMBER, roomPalette('nether', srv)).sky;
    const laminateSky = marqueeScene(EMBER, roomPalette('laminate', srv)).sky;
    expect(sky).not.toBe(laminateSky);
    const fills = [...header.querySelectorAll('svg rect')].map((rect) => rect.getAttribute('fill'));
    expect(fills).toContain(sky);
  });
});

describe('roomTheme', () => {
  it('steps a dark server colour toward ink until it reads on the ground', () => {
    // Near-black on nether's ground: stepped up.
    const stepped = serverColour('#200000', 'nether');
    expect(stepped).not.toBe('#200000');
    // A bright colour stays as it is.
    expect(serverColour('#ff7a3d', 'nether')).toBe('#ff7a3d');
  });

  it('roomStyle gives the room and the server colour; no room keeps the player room', () => {
    const site = { room: 'nether', serverColour: '#ff7a3d' } as ServerSiteView;
    expect(roomStyle(site)).toEqual({ 'data-room': 'nether', style: { '--srv': '#ff7a3d' } });
    expect(roomStyle({ ...site, room: null, serverColour: null })).toBeNull();
  });
});

describe('ServerRoom in the app', () => {
  it('the Servers place stays marked in the Room', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    const { default: App } = await import('../../App');
    renderApp(<App />);
    expect(await screen.findByRole('region', { name: 'Emberfall' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Servers', current: 'page' })).toBeInTheDocument();
  });
});
