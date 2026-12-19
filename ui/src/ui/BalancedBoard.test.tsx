import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { BalancedBoard } from './BalancedBoard';

it('keeps the cards in one list, in reading order, for the keyboard and screen readers', () => {
  render(
    <BalancedBoard>
      <section aria-label="General" />
      <section aria-label="Performance" />
      <section aria-label="Privacy" />
    </BalancedBoard>,
  );
  const board = screen.getByRole('region', { name: 'General' }).parentElement!;
  expect(board).toHaveClass('settings-board');
  expect([...board.children].map((c) => c.getAttribute('aria-label'))).toEqual(['General', 'Performance', 'Privacy']);
  // One column (jsdom lays nothing out): nothing is placed by hand.
  expect(board.dataset.columns).toBe('1');
  for (const card of board.children) expect((card as HTMLElement).style.gridArea).toBe('');
});
