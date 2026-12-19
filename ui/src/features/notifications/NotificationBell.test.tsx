import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MedalsView } from '../../ipc/schema';
import { resetBellDismissed } from '../../state/bellDismissed';
import { markBellSeen, resetBellSeen } from '../../state/bellSeen';
import { qk } from '../../state/queries';
import { beginContentInstall } from '../../state/contentProgress';
import { routeSnapshot } from '../../state/route';
import { runStore } from '../../state/runStore';
import { renderApp, sent } from '../../test/backend';
import { NotificationBell } from './NotificationBell';

const ready = { update: { state: 'ready', version: '0.2.0-beta.2' } } as const;
const bell = () => screen.findByRole('button', { name: 'Notifications' });
const panel = () => screen.getByRole('dialog', { name: 'Notifications' });

beforeEach(() => markBellSeen(0, null));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetBellSeen();
  resetBellDismissed();
});

it('lights the bell while something is new and puts it out when opened', async () => {
  const { user } = renderApp(<NotificationBell />, ready);
  const key = await bell();
  await vi.waitFor(() => expect(key).toHaveAccessibleDescription('New'));
  await user.click(key);
  expect(within(panel()).getByText('Perland Launcher 0.2.0-beta.2 is ready')).toBeVisible();
  expect(key).toHaveAttribute('aria-expanded', 'true');
  expect(key).not.toHaveAccessibleDescription();
});

it('restarts once from the bell', async () => {
  const { user, backend, calls } = renderApp(<NotificationBell />, ready);
  const handle = backend.handle;
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => (cmd === 'update_restart' ? new Promise(() => {}) : handle(cmd, args)));
  await user.click(await bell());
  await user.dblClick(await within(panel()).findByRole('button', { name: 'Restart now' }));
  expect(sent(calls, 'update_restart')).toHaveLength(1);
});

it('disables Restart now while a game runs and says why', async () => {
  const { user } = renderApp(<NotificationBell />, ready);
  await user.click(await bell());
  const restart = await within(panel()).findByRole('button', { name: 'Restart now' });
  expect(restart).toBeEnabled();
  act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'running', exit: null, update: null }));
  expect(within(panel()).getByRole('button', { name: 'Restart now' })).toBeDisabled();
  expect(within(panel()).getByText('Wait for games and installs to finish')).toBeVisible();
  expect(within(panel()).getByRole('button', { name: 'Restart now' })).toHaveAccessibleDescription('Wait for games and installs to finish');
});

it("opens a server's news from its row", async () => {
  const { user } = renderApp(<NotificationBell />, { server: 'online' });
  await user.click(await bell());
  const row = await within(panel()).findByRole('button', { name: /^News from / });
  await user.click(row);
  expect(await screen.findByRole('dialog', { name: /^News from / })).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
});

it('opens the medals from a medal row', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
  const { user } = renderApp(<NotificationBell />);
  await user.click(await bell());
  const row = (await within(panel()).findAllByRole('button', { name: /^You earned / }))[0]!;
  await user.click(row);
  expect(routeSnapshot()).toEqual({ name: 'achievements' });
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
});

it('closes a row for good with its own key, and keeps the others', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
  const { user, unmount } = renderApp(<NotificationBell />);
  await user.click(await bell());
  const rows = await within(panel()).findAllByRole('button', { name: /^You earned / });
  const name = rows[0]!.textContent!;
  const closes = within(panel()).getAllByRole('button', { name: /^Remove this notification/ });
  expect(closes).toHaveLength(rows.length);
  await user.click(closes[0]!);
  expect(within(panel()).getAllByRole('button', { name: /^You earned / })).toHaveLength(rows.length - 1);
  // Gone after a restart too.
  unmount();
  renderApp(<NotificationBell />);
  await user.click(await bell());
  await within(panel()).findAllByRole('button', { name: /^You earned / });
  expect(within(panel()).queryByText(name)).toBeNull();
});

it('closes on Escape and gives focus back to the bell', async () => {
  const { user } = renderApp(<NotificationBell />, ready);
  const key = await bell();
  await user.click(key);
  expect(panel()).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
  expect(key).toHaveFocus();
  expect(key).toHaveAttribute('aria-expanded', 'false');
});

it('closes on a press outside it', async () => {
  const { user } = renderApp(
    <>
      <NotificationBell />
      <button type="button">Elsewhere</button>
    </>,
    ready,
  );
  await user.click(await bell());
  await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
});

it('says Nothing new when there is nothing', async () => {
  const { user } = renderApp(<NotificationBell />);
  const key = await bell();
  expect(key).not.toHaveAccessibleDescription();
  await user.click(key);
  expect(await within(panel()).findByText('Nothing new')).toBeVisible();
});

it("leaves out a server whose news can't be read", async () => {
  const { user } = renderApp(<NotificationBell />, { server: 'news-off', ...ready });
  await user.click(await bell());
  expect(within(panel()).getByText('Perland Launcher 0.2.0-beta.2 is ready')).toBeVisible();
  expect(within(panel()).queryByRole('button', { name: /^News from / })).toBeNull();
});

it('disables Restart now while a Browse install runs', async () => {
  const { user } = renderApp(<NotificationBell />, ready);
  await user.click(await bell());
  expect(await within(panel()).findByRole('button', { name: 'Restart now' })).toBeEnabled();
  let end = () => {};
  act(() => {
    end = beginContentInstall();
  });
  expect(within(panel()).getByRole('button', { name: 'Restart now' })).toBeDisabled();
  act(() => end());
  expect(within(panel()).getByRole('button', { name: 'Restart now' })).toBeEnabled();
});

it('puts the lamp out when opened, even for a medal ahead of this computer\'s clock', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // The mock's medals were earned on 7 November: two days ahead of this clock.
  vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
  const { user } = renderApp(<NotificationBell />);
  const key = await bell();
  await vi.waitFor(() => expect(key).toHaveAccessibleDescription('New'));
  await user.click(key);
  await user.keyboard('{Escape}');
  expect(key).not.toHaveAccessibleDescription();
});

it('keeps the lamp out for what arrived while the panel was open', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  markBellSeen(Date.now(), null);
  const { user, qc } = renderApp(<NotificationBell />);
  const key = await bell();
  await user.click(key);
  await within(panel()).findByText('Nothing new');
  vi.setSystemTime(new Date('2026-12-06T12:01:00Z'));
  act(() =>
    qc.setQueryData<MedalsView>(qk.medals, {
      savedToAccount: false,
      medals: [{ id: 'firstGame', group: 'local', kind: 'single', unit: 'count', tier: 1, rim: 1, value: 1, goal: null, steps: [], earnedAt: '2026-12-06T12:00:30Z' }],
    }),
  );
  await within(panel()).findAllByRole('button', { name: /^You earned / });
  await user.keyboard('{Escape}');
  expect(key).not.toHaveAccessibleDescription();
});

it('closes when the keyboard leaves it', async () => {
  const { user } = renderApp(
    <>
      <NotificationBell />
      <button type="button">Next key</button>
    </>,
    ready,
  );
  await user.click(await bell());
  expect(await within(panel()).findByRole('button', { name: 'Restart now' })).toHaveFocus();
  // The row's own close key, then out of the panel.
  await user.tab();
  expect(within(panel()).getByRole('button', { name: 'Remove this notification' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Next key' })).toHaveFocus();
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
});
