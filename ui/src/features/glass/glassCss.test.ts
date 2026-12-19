import { expect, it } from 'vitest';
import css from '../../styles/app.css?raw';

// jsdom has no media features, so this pins the stylesheet itself (checked in a real browser with the system's
// transparency effects off).
it('shows Glass once the player turns it on, even when the system asks for less transparency', () => {
  expect(css).toMatch(/\n\.glass-backdrop\s*\{/);
  expect(css).not.toMatch(/prefers-reduced-transparency/);
});
