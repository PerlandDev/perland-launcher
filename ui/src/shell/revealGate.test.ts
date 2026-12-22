import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { holdReveal, resetRevealGate, whenRevealed, REVEAL_CAP_MS } from './revealGate';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  resetRevealGate();
  vi.useRealTimers();
});

it('opens on the next turn when nothing holds it', () => {
  const open = vi.fn();
  whenRevealed(open);
  expect(open).not.toHaveBeenCalled();
  vi.advanceTimersByTime(0);
  expect(open).toHaveBeenCalledTimes(1);
});

it('waits for every hold to be let go', () => {
  const open = vi.fn();
  const settings = holdReveal();
  const art = holdReveal();
  whenRevealed(open);
  settings();
  vi.advanceTimersByTime(0);
  expect(open).not.toHaveBeenCalled();
  art();
  vi.advanceTimersByTime(0);
  expect(open).toHaveBeenCalledTimes(1);
});

it('keeps waiting when one screen hands over to the next in the same turn', () => {
  // Settings load and Home mounts in one commit: the settings let go and Home's list holds, before any check runs.
  const open = vi.fn();
  const settings = holdReveal();
  whenRevealed(open);
  settings();
  const list = holdReveal();
  vi.advanceTimersByTime(0);
  expect(open).not.toHaveBeenCalled();
  list();
  vi.advanceTimersByTime(0);
  expect(open).toHaveBeenCalledTimes(1);
});

it('never waits past its cap, and opens only once', () => {
  const open = vi.fn();
  holdReveal();
  whenRevealed(open);
  vi.advanceTimersByTime(REVEAL_CAP_MS - 1);
  expect(open).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(open).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(REVEAL_CAP_MS);
  expect(open).toHaveBeenCalledTimes(1);
});

it('ignores holds once the window is shown', () => {
  const open = vi.fn();
  whenRevealed(open);
  vi.advanceTimersByTime(0);
  const late = holdReveal();
  late();
  late();
  vi.advanceTimersByTime(REVEAL_CAP_MS);
  expect(open).toHaveBeenCalledTimes(1);
});

it('lets go of a hold only once', () => {
  const open = vi.fn();
  const a = holdReveal();
  holdReveal();
  whenRevealed(open);
  a();
  a();
  vi.advanceTimersByTime(0);
  expect(open).not.toHaveBeenCalled();
});
