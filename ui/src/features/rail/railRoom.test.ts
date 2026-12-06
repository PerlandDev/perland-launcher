import { describe, expect, it } from 'vitest';
import { measureRail, roomFor } from './railRoom';

describe('roomFor', () => {
  it('counts the cabinets that fit, with a gap between each two', () => {
    // 56px cabinets with 12px gaps: 5 take 5 × 56 + 4 × 12 = 328.
    expect(roomFor({ space: 328, cabinet: 56, gap: 12, capCost: 0 }).all).toBe(5);
    expect(roomFor({ space: 327, cabinet: 56, gap: 12, capCost: 0 }).all).toBe(4);
  });
  it('leaves room for the All instances key and the seam once capped', () => {
    expect(roomFor({ space: 600, cabinet: 56, gap: 12, capCost: 90 })).toEqual({ all: 9, capped: 7 });
  });
  it('never counts below none', () => {
    expect(roomFor({ space: 20, cabinet: 56, gap: 12, capCost: 90 })).toEqual({ all: 0, capped: 0 });
  });
});

describe('measureRail', () => {
  it('has nothing to say before the rail has a height', () => {
    const nav = document.createElement('nav');
    const list = document.createElement('ul');
    nav.append(list);
    expect(measureRail(nav, list, false)).toBeNull();
  });
});
