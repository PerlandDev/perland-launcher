import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { routeSnapshot } from '../../state/route';
import { renderApp } from '../../test/backend';
import { AchievementsScreen } from './AchievementsScreen';

it('shows the medals and the Perland servers, and goes back to Home', async () => {
  const { user } = renderApp(<AchievementsScreen />, { perland: 'linked' });
  expect(await screen.findByRole('heading', { name: 'Medals and achievements', level: 1 })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Medals' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Minecraft achievements' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(routeSnapshot()).toEqual({ name: 'home', id: null });
});

it('grows with the window like the other wide screens, its medals filling as many columns as fit', async () => {
  renderApp(<AchievementsScreen />, { perland: 'linked' });
  const title = await screen.findByRole('heading', { name: 'Medals and achievements', level: 1 });
  expect(title.closest('header')).toHaveClass('max-w-[97rem]');
  expect(screen.getByRole('heading', { name: 'Medals' }).closest('.achievements')).toBeInTheDocument();
});
