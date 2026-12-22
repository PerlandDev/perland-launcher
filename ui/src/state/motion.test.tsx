import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { reducedMotion, useReducedMotion } from './motion';

afterEach(() => {
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
});

function Probe() {
  return <p>{useReducedMotion() ? 'calm' : 'moving'}</p>;
}

it("follows the launcher's own choice, never the system's", () => {
  // The system asks for less motion: the launcher still moves until the player says otherwise.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
  expect(reducedMotion()).toBe(false);
  document.documentElement.dataset.motion = 'reduced';
  expect(reducedMotion()).toBe(true);
});

it('updates a component when the choice changes', async () => {
  render(<Probe />);
  expect(screen.getByText('moving')).toBeInTheDocument();
  await act(async () => {
    document.documentElement.dataset.motion = 'reduced';
    await Promise.resolve();
  });
  expect(screen.getByText('calm')).toBeInTheDocument();
  await act(async () => {
    delete document.documentElement.dataset.motion;
    await Promise.resolve();
  });
  expect(screen.getByText('moving')).toBeInTheDocument();
});
