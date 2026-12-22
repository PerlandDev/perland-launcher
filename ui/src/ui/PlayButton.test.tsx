import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import css from '../styles/app.css?raw';
import { renderWithProviders } from '../test/render';
import { PlayButton } from './PlayButton';

/** Lays every label out as if each letter took `perLetter` px at full size and 3/4 of that a step down, in a face
 *  `room` px wide: jsdom draws nothing, so the button's own measuring sees these numbers. */
function layOut(perLetter: number, room = 232) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('play-label') ? room : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    const letters = this.textContent?.length ?? 0;
    return Math.round(letters * perLetter * (this.dataset.fit === 'tight' ? 0.75 : 1));
  });
}

afterEach(() => vi.restoreAllMocks());

const play = (state: 'idle' | 'running' | 'stopping') => <PlayButton state={state} progress={null} onPlay={() => {}} onStop={() => {}} />;

it("steps a label that doesn't fit the face down a size, rather than letting it run out of the button", () => {
  // "Stopping…" at 30px a letter is 270px: wider than the 232px face, as "Deteniendo…" is in Spanish.
  layOut(30);
  renderWithProviders(play('stopping'));
  expect(screen.getByText('Stopping…')).toHaveAttribute('data-fit', 'tight');
});

it('keeps a label that fits at full size', () => {
  layOut(20);
  renderWithProviders(play('running'));
  expect(screen.getByText('Stop')).not.toHaveAttribute('data-fit');
});

it('measures again when the label changes', () => {
  layOut(30);
  const { rerender } = renderWithProviders(play('stopping'));
  expect(screen.getByText('Stopping…')).toHaveAttribute('data-fit', 'tight');
  rerender(play('idle'));
  expect(screen.getByText('Play')).not.toHaveAttribute('data-fit');
});

it('sets the step down and, past it, an ellipsis, never an overflow', () => {
  expect(css).toMatch(/\.play-label\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/);
  expect(css).toMatch(/\.play-label\[data-fit='tight'\]\s*\{[^}]*font-size:\s*0\.75em;/);
});
