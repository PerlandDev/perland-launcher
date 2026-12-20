import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { JumpLinks } from './JumpLinks';

const JUMPS = [
  { key: 'general', label: 'General', target: '#a' },
  { key: 'performance', label: 'Performance', target: '#b' },
  { key: 'about', label: 'About', target: '#c' },
];

/** A scroller holding the index and three parts, each placed at `tops` (px from the scroller's top). jsdom lays nothing
 *  out, so the boxes are given by hand. */
function page(tops: number[]) {
  const view = render(
    <div data-testid="scroller" style={{ overflowY: 'auto' }}>
      <div data-jump-root>
        <JumpLinks jumps={JUMPS} />
        <h2 id="a">General</h2>
        <h2 id="b">Performance</h2>
        <h2 id="c">About</h2>
      </div>
    </div>,
  );
  const scroller = screen.getByTestId('scroller');
  const place = (el: Element, top: number) => (el.getBoundingClientRect = () => ({ top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top, toJSON: () => ({}) }));
  place(scroller, 0);
  Object.defineProperties(scroller, { clientHeight: { value: 600, configurable: true }, scrollHeight: { value: 2000, configurable: true } });
  ['#a', '#b', '#c'].forEach((id, i) => place(view.container.querySelector(id)!, tops[i]!));
  return { scroller, place: (i: number, top: number) => place(view.container.querySelector(['#a', '#b', '#c'][i]!)!, top) };
}
const keys = () => within(screen.getByRole('navigation'));

it('gives every part a key with its glyph, the first in view at the start', () => {
  const { scroller } = page([0, 700, 1400]);
  act(() => void fireEvent.scroll(scroller));
  expect(keys().getAllByRole('button').map((b) => b.textContent)).toEqual(['General', 'Performance', 'About']);
  expect(keys().getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'location');
  expect(keys().getByRole('button', { name: 'Performance' })).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('navigation').querySelectorAll('.jump-slot svg')).toHaveLength(3);
});

it('presses the key of the part that reaches the top of the page as it scrolls', () => {
  const { scroller, place } = page([0, 700, 1400]);
  place(0, -700);
  place(1, 40);
  act(() => void fireEvent.scroll(scroller));
  expect(keys().getByRole('button', { name: 'Performance' })).toHaveAttribute('aria-current', 'location');
  expect(keys().getByRole('button', { name: 'General' })).not.toHaveAttribute('aria-current');
});

it('presses the last key at the very end, where the last part may never reach the top', () => {
  const { scroller } = page([-1400, -700, 300]);
  scroller.scrollTop = 1400;
  act(() => void fireEvent.scroll(scroller));
  expect(keys().getByRole('button', { name: 'About' })).toHaveAttribute('aria-current', 'location');
});

it('keeps the key that was pressed marked, even when its part cannot reach the top (the page ends first)', () => {
  const { scroller, place } = page([0, 700, 1400]);
  act(() => void fireEvent.scroll(scroller));
  fireEvent.click(keys().getByRole('button', { name: 'Performance' }));
  // The page scrolled as far as it goes: Performance sits low and About, the last part, is in view at the very end.
  place(0, -1400);
  place(1, 300);
  place(2, 500);
  scroller.scrollTop = 1400;
  act(() => void fireEvent.scroll(scroller));
  expect(keys().getByRole('button', { name: 'Performance' })).toHaveAttribute('aria-current', 'location');
  expect(keys().getByRole('button', { name: 'About' })).not.toHaveAttribute('aria-current');
});

it('follows the page again once the player scrolls it themselves', () => {
  const { scroller, place } = page([0, 700, 1400]);
  fireEvent.click(keys().getByRole('button', { name: 'Performance' }));
  place(0, -1400);
  place(1, -700);
  place(2, 40);
  fireEvent.wheel(scroller);
  act(() => void fireEvent.scroll(scroller));
  expect(keys().getByRole('button', { name: 'About' })).toHaveAttribute('aria-current', 'location');
});
