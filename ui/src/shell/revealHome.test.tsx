import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { stopMockRuns } from '../ipc/mock';
import { Home } from '../features/home/Home';
import { renderApp } from '../test/backend';
import { resetRevealGate, whenRevealed } from './revealGate';

afterEach(() => {
  resetRevealGate();
  stopMockRuns();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

// The window opens on the instance's own picture, never on the generated hills it replaces a moment later.
it("keeps the window hidden until Home's picture is drawn", async () => {
  const open = vi.fn();
  whenRevealed(open);
  const { container } = renderApp(<Home id="sky-islands" />);
  const banner = await waitFor(() => {
    const img = container.querySelector<HTMLImageElement>('img.marquee-banner');
    expect(img).not.toBeNull();
    return img!;
  });
  await settle();
  expect(open).not.toHaveBeenCalled();
  fireEvent.load(banner);
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
});

it('shows it as soon as Home is drawn when the instance has no picture of its own', async () => {
  const open = vi.fn();
  whenRevealed(open);
  renderApp(<Home id="creative-flat" />);
  expect(await screen.findByRole('heading', { name: /Creative Flat/i })).toBeInTheDocument();
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
});

it("doesn't wait for a picture that fails to decode", async () => {
  const open = vi.fn();
  whenRevealed(open);
  const { container } = renderApp(<Home id="sky-islands" />);
  const banner = await waitFor(() => {
    const img = container.querySelector<HTMLImageElement>('img.marquee-banner');
    expect(img).not.toBeNull();
    return img!;
  });
  fireEvent.error(banner);
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
});
