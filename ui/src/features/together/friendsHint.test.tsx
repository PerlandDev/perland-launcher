import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { resetFriendsHint } from '../../state/friendsHintSeen';
import { runStore } from '../../state/runStore';
import { renderApp } from '../../test/backend';
import { Home } from '../home/Home';

const TITLE = 'New: play with friends';

beforeEach(() => resetFriendsHint({ seen: false }));
afterEach(async () => {
  await i18n.changeLanguage('en');
});

async function home(id = 'asalith-fields', name = 'Asalith Fields') {
  const app = renderApp(<Home id={id} />, { perland: 'signedIn', free: 'none', server: 'online' });
  await screen.findByRole('heading', { name });
  return app;
}

describe('The friends hint', () => {
  it('says what the key does the first time Home shows it', async () => {
    await home();
    const hint = screen.getByRole('group', { name: TITLE });
    expect(within(hint).getByText('Get a server with your mods, or share the modpack. Friends get the same mods.')).toBeInTheDocument();
    expect(within(hint).getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    expect(within(hint).getByRole('button', { name: 'Show me' })).toBeInTheDocument();
  });

  it('goes for good with Not now', async () => {
    const { user, unmount } = await home();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('group', { name: TITLE })).not.toBeInTheDocument();
    unmount();
    resetFriendsHint({ seen: false, keepStored: true });
    await home();
    expect(screen.queryByRole('group', { name: TITLE })).not.toBeInTheDocument();
  });

  it('opens the choice with Show me', async () => {
    const { user } = await home();
    await user.click(screen.getByRole('button', { name: 'Show me' }));
    expect(screen.getByRole('dialog', { name: 'Play Asalith Fields with friends' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: TITLE })).not.toBeInTheDocument();
  });

  it('goes once the key itself is used', async () => {
    const { user } = await home();
    await user.click(screen.getByRole('button', { name: 'Play with friends' }));
    expect(screen.queryByRole('group', { name: TITLE })).not.toBeInTheDocument();
  });

  it('speaks of the invite link on a server instance', async () => {
    await home('survival', 'Survival');
    const hint = screen.getByRole('group', { name: TITLE });
    expect(within(hint).getByText('Send friends one link: they get the same mods and join this server.')).toBeInTheDocument();
  });

  it('waits while the game runs', async () => {
    await home();
    act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'running', exit: null, update: null }));
    expect(screen.queryByRole('group', { name: TITLE })).not.toBeInTheDocument();
  });

  it('speaks Spanish', async () => {
    await i18n.changeLanguage('es');
    await home();
    expect(screen.getByRole('group', { name: 'Nuevo: juega con amigos' })).toBeInTheDocument();
  });
});
