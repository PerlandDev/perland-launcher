import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useShownAfter } from './useShownAfter';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("says nothing for a step's first moment, then says it is at work until it ends", () => {
  const { result, rerender } = renderHook(({ on }) => useShownAfter(on), { initialProps: { on: true } });
  expect(result.current).toBe(false);
  act(() => void vi.advanceTimersByTime(249));
  expect(result.current).toBe(false);
  act(() => void vi.advanceTimersByTime(1));
  expect(result.current).toBe(true);
  rerender({ on: false });
  expect(result.current).toBe(false);
});

it('starts unshown again for the next step', () => {
  const { result, rerender } = renderHook(({ on }) => useShownAfter(on), { initialProps: { on: true } });
  act(() => void vi.advanceTimersByTime(300));
  rerender({ on: false });
  rerender({ on: true });
  expect(result.current).toBe(false);
});

it('never shows a step that ends at once', () => {
  const { result, rerender } = renderHook(({ on }) => useShownAfter(on), { initialProps: { on: true } });
  act(() => void vi.advanceTimersByTime(100));
  rerender({ on: false });
  act(() => void vi.advanceTimersByTime(500));
  expect(result.current).toBe(false);
});
