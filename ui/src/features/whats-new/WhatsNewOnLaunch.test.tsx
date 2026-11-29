import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { ReleaseNotes } from '../../ipc/schema';
import { navigate } from '../../state/route';
import { runStore } from '../../state/runStore';
import { renderApp, sent } from '../../test/backend';
import { WhatsNewOnLaunch } from './WhatsNewOnLaunch';

// The mock backend runs version 0.1.0 (contract/app_info.json).
const notes: ReleaseNotes = {
  versions: ['0.0.9', '0.1.0'],
  groups: [{ base: '0.1.0', date: '2026-11-20', notes: [{ id: 'c', kind: 'new', since: '0.1.0', en: 'You can draw your own skin.', es: 'Puedes dibujar tu propia skin.' }] }],
};
const updated = { release: true, whatsNewSeen: '0.0.9' } as const;
const SETTLE = 20;
/** Long enough for the check and its settle wait to have run. */
const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, SETTLE + 80)));

it('opens once the first screen has settled, and marks the notes seen', async () => {
  const { user, calls, backend } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, updated);
  expect(await screen.findByRole('dialog', { name: "What's new" })).toBeInTheDocument();
  expect(screen.getByText('You can draw your own skin.')).toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(1);
  expect(await backend.handle('whats_new_seen')).toBe('0.1.0');
  await user.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('waits for the next launch when another dialog is open', async () => {
  const other = document.createElement('dialog');
  other.setAttribute('open', '');
  document.body.append(other);
  try {
    const { calls, backend } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, updated);
    await settled();
    expect(screen.queryByRole('dialog', { name: "What's new" })).not.toBeInTheDocument();
    expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
    expect(await backend.handle('whats_new_seen')).toBe('0.0.9');
  } finally {
    other.remove();
  }
});

it('waits for the next launch when a link opened another screen', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, updated);
  // What a perland:// link does on launch: a screen, not a dialog.
  act(() => navigate({ name: 'joinServer', invite: 'asalith' }));
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
});

it('waits for the next launch when a game is starting', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, updated);
  act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'running', exit: null, update: null }));
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
});

it('counts a fresh install as having seen the running version, and opens nothing', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone={false} anonymousData="share" notes={notes} settleMs={SETTLE} />, { ...updated, whatsNewSeen: null });
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(1);
});

it('does nothing in a dev build', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, { whatsNewSeen: '0.0.9' });
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
});

it('checks once per launch', async () => {
  const { user, calls, rerender, qc } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="share" notes={notes} settleMs={SETTLE} />, updated);
  await user.click(await screen.findByRole('button', { name: 'Got it' }));
  rerender(
    <QueryClientProvider client={qc}>
      <WhatsNewOnLaunch firstRunDone anonymousData="share" notes={{ ...notes }} settleMs={SETTLE} />
    </QueryClientProvider>,
  );
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(1);
});

const asking = { ...updated, dataSharing: 'ask' } as const;

it('asks an existing player first, then shows What\'s new in the same launch', async () => {
  const { user, calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="ask" notes={notes} settleMs={SETTLE} />, asking);
  expect(await screen.findByRole('alertdialog', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: "What's new" })).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Share anonymous data' }));
  expect(await screen.findByRole('dialog', { name: "What's new" })).toBeInTheDocument();
  expect(screen.getByText('You can draw your own skin.')).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(1);
});

it.each(['share', 'dontShare'] as const)('does not ask a player who already answered (%s)', async (answer) => {
  renderApp(<WhatsNewOnLaunch firstRunDone anonymousData={answer} notes={notes} settleMs={SETTLE} />, { ...updated, dataSharing: answer });
  expect(await screen.findByRole('dialog', { name: "What's new" })).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('does not ask during the first run', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone={false} anonymousData="ask" notes={notes} settleMs={SETTLE} />, { ...asking, whatsNewSeen: null });
  await settled();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(sent(calls, 'settings_set')).toHaveLength(0);
});

it('waits for the next launch to ask when the moment is wrong', async () => {
  const other = document.createElement('dialog');
  other.setAttribute('open', '');
  document.body.append(other);
  try {
    const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="ask" notes={notes} settleMs={SETTLE} />, asking);
    await settled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(sent(calls, 'settings_set')).toHaveLength(0);
  } finally {
    other.remove();
  }
});

it('waits for the next launch to ask when a link opened another screen', async () => {
  const { calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="ask" notes={notes} settleMs={SETTLE} />, asking);
  act(() => navigate({ name: 'joinServer', invite: 'asalith' }));
  await settled();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(sent(calls, 'settings_set')).toHaveLength(0);
});

it('asks in a dev build too, and shows nothing after', async () => {
  const { user } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="ask" notes={notes} settleMs={SETTLE} />, { dataSharing: 'ask', whatsNewSeen: '0.0.9' });
  await user.click(await screen.findByRole('button', { name: "Don't share" }));
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('asks and opens nothing after when there is nothing new', async () => {
  const { user, calls } = renderApp(<WhatsNewOnLaunch firstRunDone anonymousData="ask" notes={notes} settleMs={SETTLE} />, { ...asking, whatsNewSeen: '0.1.0' });
  await user.click(await screen.findByRole('button', { name: "Don't share" }));
  await settled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(sent(calls, 'whats_new_mark')).toHaveLength(0);
});
