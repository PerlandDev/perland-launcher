import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import type { MockOptions } from '../../ipc/mock';
import { runStore } from '../../state/runStore';
import { renderApp } from '../../test/backend';
import { Home } from '../home/Home';

const INVITE = `https://play.example.com/${'A'.repeat(43)}`;

afterEach(async () => {
  await i18n.changeLanguage('en');
});

async function home(id: string, name: string, options: MockOptions = {}) {
  const app = renderApp(<Home id={id} />, options);
  await screen.findByRole('heading', { name });
  return app;
}

async function choose(options: MockOptions = { perland: 'signedIn', free: 'none' }) {
  const app = await home('asalith-fields', 'Asalith Fields', options);
  await app.user.click(screen.getByRole('button', { name: 'Play with friends' }));
  return { ...app, box: screen.getByRole('dialog', { name: 'Play Asalith Fields with friends' }) };
}

describe('Invite friends', () => {
  it('shows the server invite link and copies it', async () => {
    const { user } = await home('survival', 'Survival', { server: 'online' });
    await user.click(screen.getByRole('button', { name: 'Invite friends' }));
    const box = screen.getByRole('dialog', { name: 'Invite friends to Survival' });
    expect(within(box).getByText(INVITE)).toBeInTheDocument();
    expect(within(box).getByText(/Perland Launcher gets them the same game and mods/)).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Copy invite link' }));
    expect(await navigator.clipboard.readText()).toBe(INVITE);
  });

  it('says who gets in on a whitelisted server', async () => {
    const { user } = await home('survival', 'Survival', { server: 'whitelisted' });
    await user.click(screen.getByRole('button', { name: 'Invite friends' }));
    const box = screen.getByRole('dialog', { name: 'Invite friends to Survival' });
    expect(within(box).getByText('Only players you add can join.')).toBeInTheDocument();
  });

  it('stays open to copy while the game runs', async () => {
    const { user } = await home('survival', 'Survival', { server: 'online' });
    act(() => runStore.apply({ type: 'run_state', instance: 'survival', state: 'running', exit: null, update: null }));
    expect(screen.getByRole('button', { name: 'Invite friends' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Invite friends' }));
    expect(screen.getByRole('dialog', { name: 'Invite friends to Survival' })).toBeInTheDocument();
  });
});

describe('The friends key', () => {
  it('sits between Mods & packs and More options', async () => {
    await home('creative-flat', 'Creative Flat');
    const keys = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    const mods = keys.findIndex((k) => k?.startsWith('Mods & packs'));
    expect(keys[mods + 1]).toBe('Play with friends');
    expect(keys[mods + 2]).toBe('More options');
  });

  it('is gone while the invite link no longer works', async () => {
    await home('survival', 'Survival', { server: 'gone' });
    await screen.findByText(/This invite link stopped working/);
    expect(screen.queryByRole('button', { name: 'Invite friends' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play with friends' })).not.toBeInTheDocument();
  });
});

describe('Play with friends', () => {
  it('asks how to play and leads to the free server', async () => {
    const { box, user } = await choose();
    expect(within(box).getByText('How do you want to play?')).toBeInTheDocument();
    const online = within(box).getByRole('radio', { name: /Play together online/ });
    expect(online).toBeChecked();
    await user.click(within(box).getByRole('button', { name: 'Continue' }));
    const friends = await screen.findByRole('dialog', { name: 'Play Asalith Fields with friends' });
    expect(within(friends).getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('leads to sharing the modpack as a file', async () => {
    const { box, user } = await choose();
    await user.click(within(box).getByRole('radio', { name: /Just share the modpack/ }));
    await user.click(within(box).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('dialog', { name: 'Share Asalith Fields' })).toBeInTheDocument();
  });

  it('says why playing online is off when signed out, and picks the modpack', async () => {
    const { box } = await choose({});
    expect(within(box).getByRole('radio', { name: /Play together online/ })).toBeDisabled();
    expect(within(box).getByText('Sign in to Perland first.')).toBeInTheDocument();
    expect(within(box).getByRole('radio', { name: /Just share the modpack/ })).toBeChecked();
  });

  it('says why playing online is off with a free server already', async () => {
    const { box } = await choose({ perland: 'signedIn', free: 'has' });
    expect(within(box).getByRole('radio', { name: /Play together online/ })).toBeDisabled();
    expect(within(box).getByText('You already have a free server.')).toBeInTheDocument();
  });

  it('shows Free only while a free server can be made', async () => {
    const { box } = await choose();
    expect(within(box).getByText('Free')).toBeInTheDocument();
  });

  it('offers a team server, not called free, once the free server exists', async () => {
    const { box } = await choose({ perland: 'signedIn', free: 'has', teams: 'some' });
    expect(within(box).getByRole('radio', { name: /Play together online/ })).toBeEnabled();
    expect(within(box).queryByText('Free')).not.toBeInTheDocument();
  });

  it('waits for the game to stop', async () => {
    const { box } = await choose();
    act(() => runStore.apply({ type: 'run_state', instance: 'asalith-fields', state: 'running', exit: null, update: null }));
    expect(within(box).getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(within(box).getByText('Stop the game first.')).toBeInTheDocument();
  });

  it('speaks Spanish', async () => {
    await i18n.changeLanguage('es');
    renderApp(<Home id="asalith-fields" />);
    expect(await screen.findByRole('button', { name: 'Jugar con amigos' })).toBeInTheDocument();
  });
});
