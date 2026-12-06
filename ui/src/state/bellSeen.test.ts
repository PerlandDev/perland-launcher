import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { markBellSeen, readBellSeen, resetBellSeen, useBellSeen } from './bellSeen';

const KEY = 'perland.bellSeen';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetBellSeen();
});

it('starts at now on the first read, so nothing before counts as new', () => {
  expect(readBellSeen()).toEqual({ at: Date.parse('2026-12-06T12:00:00Z'), update: null });
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ at: Date.parse('2026-12-06T12:00:00Z'), update: null });
});

it('keeps what the bell last showed across launches', () => {
  markBellSeen(5, '1.2.0');
  resetBellSeen({ keepStored: true });
  expect(readBellSeen()).toEqual({ at: 5, update: '1.2.0' });
});

it('treats a stored value of another shape as missing', () => {
  localStorage.setItem(KEY, '{"at":"soon"}');
  expect(readBellSeen()).toEqual({ at: Date.now(), update: null });
});

it('still goes out in this session when storage is blocked', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const { result } = renderHook(() => useBellSeen());
  expect(result.current).toEqual({ at: Date.now(), update: null });
  act(() => markBellSeen(Date.now() + 1000, '1.2.0'));
  expect(result.current).toEqual({ at: Date.now() + 1000, update: '1.2.0' });
});

it('gives the same object until it changes', () => {
  const { result, rerender } = renderHook(() => useBellSeen());
  const first = result.current;
  rerender();
  expect(result.current).toBe(first);
});
