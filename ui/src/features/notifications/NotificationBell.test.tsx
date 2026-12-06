import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { markBellSeen, resetBellSeen } from '../../state/bellSeen';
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
