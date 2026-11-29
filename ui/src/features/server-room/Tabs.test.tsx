import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { createMockBackend } from '../../ipc/mock';
import { inviteOf } from '../../ipc/mockServers';
import type { ServerNews, ServerSiteView } from '../../ipc/schema';
import { navigate, routeSnapshot, useRoute } from '../../state/route';
import { renderWithProviders } from '../../test/render';
import { ServerRoom } from './ServerRoom';

const EMBER = inviteOf('M');
/** The test's own process: the zone dates are read in (setup.ts sets UTC). */
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

function Routed() {
  const route = useRoute();
  return route.name === 'server-room' ? <ServerRoom invite={route.invite} tab={route.tab} packageId={route.packageId} /> : null;
}

function renderRoom({ site, news }: { site?: (s: ServerSiteView) => ServerSiteView; news?: ServerNews | null } = {}) {
  const backend = createMockBackend();
  const calls: { cmd: string; args: Record<string, unknown> }[] = [];
  const result = renderWithProviders(<Routed />, {
    ipc: async (cmd, args) => {
      calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
      if (cmd === 'server_news' && news !== undefined) return news;
      const reply = await backend.handle(cmd, args);
      return cmd === 'server_site' && site && reply ? site(reply as ServerSiteView) : reply;
    },
  });
  return { ...result, calls };
}

/** Everything in the panel that lights: the Play face and any primary key. */
const litKeys = (panel: HTMLElement) => [...panel.querySelectorAll('button')].filter((b) => b.classList.contains('play') || b.classList.contains('btn-primary'));

describe('Server Room tabs', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });
  afterEach(() => {
    vi.useRealTimers();
    env.TZ = 'UTC';
  });

  it('Home shows Play as the only lit key', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    renderRoom();
    expect(await screen.findByRole('heading', { name: 'Ember VIP' })).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel');
    const lit = litKeys(panel);
    expect(lit).toHaveLength(1);
    expect(lit[0]).toHaveAccessibleName('Play');
    // The featured package opens its page in the store, never a buy.
    await screen.findByRole('button', { name: 'See package: Ember VIP' });
  });

  it('the featured package opens its page', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    const { user } = renderRoom();
    await user.click(await screen.findByRole('button', { name: 'See package: Ember VIP' }));
    expect(routeSnapshot()).toMatchObject({ name: 'server-room', tab: 'store', packageId: 'ember-vip' });
  });

  it('goal meter uses blue blocks and says the percent in words', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    renderRoom();
    const meter = await screen.findByRole('progressbar', { name: 'Community goal: A new spawn' });
    expect(meter).toHaveAttribute('aria-valuenow', '62');
    const blocks = meter.querySelectorAll('span');
    expect(blocks).toHaveLength(20);
    // 62% lights 12 of 20 blocks, in the meter's blue.
    expect(meter.querySelectorAll('span[data-on]')).toHaveLength(12);
    expect(meter.className).toBe('meter');
    expect(screen.getByText('62% this month')).toBeInTheDocument();
  });

  it('events read their time in the local zone', async () => {
    env.TZ = 'America/Mexico_City';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    navigate({ name: 'server-room', invite: EMBER, tab: 'events' });
    renderRoom({
      site: (s) => ({ ...s, page: { ...s.page, announcements: [] } }),
      news: {
        posts: [
          {
            id: 'e1',
            type: 'event',
            title: 'Nether siege',
            body: '',
            // 02:14 UTC on Dec 1 is 8:14 PM on Nov 30 in Mexico City.
            startsAt: '2026-12-01T02:14:00Z',
            endsAt: null,
            imageVersion: null,
            modpack: null,
            createdAt: '2026-11-28T10:00:00Z',
          },
        ],
        nextBefore: null,
        seen: null,
      },
    });
    const events = await screen.findByRole('region', { name: 'Events' });
    expect(await within(events).findByText('Nether siege')).toBeInTheDocument();
    expect(within(events).getByText('Today 8:14 PM')).toBeInTheDocument();
    const countdown = within(events).getByText('Starts in 14 h 14 min');
    expect(countdown.closest('[aria-live="polite"]')).not.toBeNull();
    expect(within(events).getByText('Times in your time zone.')).toBeInTheDocument();
  });

  it('community tab hidden when the page turns it off', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'home' });
    renderRoom({ site: (s) => ({ ...s, page: { ...s.page, communityTab: false } }) });
    const tabs = within(await screen.findByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Home', 'Store', 'Events & news']);
  });

  it('Discord link shows its host', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'community' });
    const { user, calls } = renderRoom();
    const link = await screen.findByRole('button', { name: 'Join our Discord (discord.gg)' });
    expect(within(link).getByText('discord.gg')).toBeInTheDocument();
    await user.click(link);
    expect(calls.find((c) => c.cmd === 'open_link')?.args).toEqual({ url: 'https://discord.gg/emberfall' });
  });

  it('community draws rules, questions and supporters as text', async () => {
    navigate({ name: 'server-room', invite: EMBER, tab: 'community' });
    renderRoom({ site: (s) => ({ ...s, page: { ...s.page, rules: ['<b>Be kind</b>'] } }) });
    const rule = await screen.findByText('<b>Be kind</b>');
    expect(rule.querySelector('b')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Are ranks pay to win?' })).toBeInTheDocument();
    expect(screen.getByText('Ranks are cosmetic').tagName).toBe('LI');
    expect(screen.getByText('Caro')).toBeInTheDocument();
  });
});
