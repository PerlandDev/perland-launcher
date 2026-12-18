import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderApp, sent } from '../../test/backend';
import { AllInstances } from './AllInstances';

const titles = (section: string) =>
  within(screen.getByRole('region', { name: section }))
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);

it('lists the pinned in the rail order, then everything else by last played', async () => {
  const { backend } = renderApp(<AllInstances />, { many: true });
  backend.state.settings.pinnedInstances = ['tech-factory', 'oneblock'];
  await screen.findByRole('heading', { name: 'Tech Factory' });
  expect(titles('Kept in the rail')).toEqual(['Tech Factory', 'Oneblock']);
  expect(titles('Everything else').slice(0, 3)).toEqual(['Survival con los panas', 'Create & Steam', 'Skyblock Realms']);
});

it('finds by name or version and keeps one kind', async () => {
  const { user } = renderApp(<AllInstances />, { many: true });
  await screen.findByRole('heading', { name: 'Ocean Base' });
  await user.type(screen.getByRole('searchbox', { name: 'Search by name or version' }), 'b1.7');
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Old Beta Nostalgia']);
  await user.clear(screen.getByRole('searchbox', { name: 'Search by name or version' }));
  await user.click(screen.getByRole('button', { name: /^Modded/ }));
  const shown = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  expect(shown).toContain('Magic & Dungeons');
  expect(shown).not.toContain('Redstone Lab');
});

it('keeps an instance in the rail with its bookmark key, saved in the settings', async () => {
  const { user, calls } = renderApp(<AllInstances />, { many: true });
  await user.click(await screen.findByRole('button', { name: 'Keep Ocean Base in the rail' }));
  const saved = sent(calls, 'settings_set').at(-1) as { settings: { pinnedInstances: string[] } };
  // The first time, the default pins (the first four) become the player's own list, with the new one last.
  expect(saved.settings.pinnedInstances.at(-1)).toBe('ocean-base');
  expect(saved.settings.pinnedInstances).toHaveLength(5);
});

it('switches to the list and remembers it', async () => {
  const { user } = renderApp(<AllInstances />, { many: true });
  await user.click(await screen.findByRole('button', { name: 'List' }));
  expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
  expect(localStorage.getItem('perland.instancesView')).toBe('list');
  localStorage.removeItem('perland.instancesView');
});

it("opens a tile's ⋯ menu in the window's own layer, so the tile never scrolls or clips it", async () => {
  const { user } = renderApp(<AllInstances />, { many: true });
  await screen.findByRole('heading', { name: 'Ocean Base' });
  const tile = screen.getByRole('heading', { name: 'Ocean Base' }).closest('article')!;
  await user.click(within(tile).getByRole('button', { name: 'More for Ocean Base' }));
  const menu = screen.getByRole('menu');
  expect(menu).toHaveAttribute('data-placement', 'float');
  expect(tile).not.toContainElement(menu);
});
