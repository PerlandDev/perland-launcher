import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const show = vi.fn(() => Promise.resolve());
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ show }) }));

beforeEach(() => {
  show.mockClear();
  vi.resetModules();
});

// The window opens hidden (tauri.conf.json), so the player never sees the webview's white page or the unstyled one
// before the launcher paints in its theme: the UI shows it once its first screen is in place.
it('shows the window once the first screen has rendered, and only once', async () => {
  const { RevealWindow } = await import('./revealWindow');
  expect(show).not.toHaveBeenCalled();
  const { rerender } = render(
    <StrictMode>
      <RevealWindow />
    </StrictMode>,
  );
  await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(1));
  rerender(
    <StrictMode>
      <RevealWindow />
    </StrictMode>,
  );
  expect(show).toHaveBeenCalledTimes(1);
});

it('never throws when there is no window to show (a plain browser)', async () => {
  show.mockImplementationOnce(() => Promise.reject(new Error('no window')));
  const { RevealWindow } = await import('./revealWindow');
  expect(() => render(<RevealWindow />)).not.toThrow();
  await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(1));
});
