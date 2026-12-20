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
  // backdrop is blurred once, and the bars and the screen are plain tinted colour over it. Only a dialog blurs live, and
  // only where the webview paints it reliably (WebView2 on Windows, `data-live-blur`).
  const rules = [...css.matchAll(/([^{}]*)\{[^{}]*backdrop-filter/g)].map((m) => (m[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').trim());
  expect(rules.length).toBeGreaterThan(0);
  for (const selector of rules) expect(selector).toMatch(/^:root\[data-glass\]\[data-live-blur\]/);
  expect(css).toMatch(/\.glass-backdrop > \*\s*\{[^}]*filter:\s*blur\(/);
});
