import { expect, it } from 'vitest';
import css from '../../styles/app.css?raw';

// jsdom has no media features, so this pins the stylesheet itself (checked in a real browser with the system's
// transparency effects off).
it('shows Glass once the player turns it on, even when the system asks for less transparency', () => {
  expect(css).toMatch(/\n\.glass-backdrop\s*\{/);
  expect(css).not.toMatch(/prefers-reduced-transparency/);
});

it('blurs the picture behind the window itself instead of blurring through the bars, which Linux draws wrong', () => {
  // backdrop-filter leaves the title bar and the rail unpainted in WebKitGTK without a GPU (a virtual machine): the
  // backdrop is blurred once, and the bars and the screen are plain tinted colour over it.
  expect(css).not.toMatch(/backdrop-filter/);
  expect(css).toMatch(/\.glass-backdrop > \*\s*\{[^}]*filter:\s*blur\(/);
});
