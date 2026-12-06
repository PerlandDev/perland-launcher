import { describe, expect, it } from 'vitest';
import { DEFAULT_PINS, pinnedOf, railPlan, setPinned, togglePin } from './railPlan';

const order = (n: number) => Array.from({ length: n }, (_, i) => `i${i}`);
/** A rail with room for eight cabinets, seven beside the All instances key. */
const room = { all: 8, capped: 7 };

describe('pinnedOf', () => {
  it('keeps the first few of the order until the player chooses', () => {
    expect(pinnedOf(order(10), null)).toEqual(order(DEFAULT_PINS));
  });
  it('keeps the chosen ones that still exist, in the chosen order', () => {
    expect(pinnedOf(order(10), ['i5', 'gone', 'i1'])).toEqual(['i5', 'i1']);
  });
  it('keeps an empty choice empty', () => {
    expect(pinnedOf(order(10), [])).toEqual([]);
  });
});

describe('togglePin', () => {
  it('turns the default into a choice the first time', () => {
    expect(togglePin(order(10), null, 'i7')).toEqual([...order(DEFAULT_PINS), 'i7']);
    expect(togglePin(order(10), null, 'i0')).toEqual(['i1', 'i2', 'i3']);
  });
  it('drops ids that no longer exist', () => {
    expect(togglePin(order(10), ['gone', 'i2'], 'i3')).toEqual(['i2', 'i3']);
  });
  it('sets several at once', () => {
    expect(setPinned(order(10), ['i2'], ['i4', 'i2', 'i5'], true)).toEqual(['i2', 'i4', 'i5']);
    expect(setPinned(order(10), ['i2', 'i4'], ['i4'], false)).toEqual(['i2']);
  });
});

describe('railPlan', () => {
  it('shows every instance while they all fit', () => {
    const plan = railPlan({ order: order(8), pinned: null, lastPlayed: new Map(), selected: null, room });
    expect(plan).toEqual({ capped: false, pinned: order(8), recent: [], hidden: 0 });
  });
  it('shows every instance when the rail cannot be measured', () => {
    const plan = railPlan({ order: order(40), pinned: null, lastPlayed: new Map(), selected: null, room: null });
    expect(plan.capped).toBe(false);
  });
  it('counts the damaged cabinets in the room', () => {
    expect(railPlan({ order: order(7), damaged: 1, pinned: null, lastPlayed: new Map(), selected: null, room }).capped).toBe(false);
    expect(railPlan({ order: order(7), damaged: 2, pinned: null, lastPlayed: new Map(), selected: null, room }).capped).toBe(true);
  });
  it('never caps when capping would hide nothing', () => {
    const plan = railPlan({ order: order(4), damaged: 1, pinned: null, lastPlayed: new Map(), selected: null, room: { all: 3, capped: 2 } });
    expect(plan.capped).toBe(false);
  });
  it('keeps only as many recent ones as fit beside the key', () => {
    const lastPlayed = new Map(order(12).map((id, i) => [id, 100 - i]));
    const tight = railPlan({ order: order(12), pinned: null, lastPlayed, selected: null, room: { all: 6, capped: 5 } });
    expect(tight.recent).toEqual(['i4']);
    const full = railPlan({ order: order(12), pinned: null, lastPlayed, selected: null, room: { all: 4, capped: 3 } });
    expect(full.recent).toEqual([]);
    // The instance on screen keeps its cabinet even with no room left.
    const shown = railPlan({ order: order(12), pinned: null, lastPlayed, selected: 'i9', room: { all: 4, capped: 3 } });
    expect(shown.recent).toEqual(['i9']);
  });
  it('keeps the pinned and the three last played once they would overflow', () => {
    const lastPlayed = new Map([
      ['i9', 50],
      ['i6', 90],
      ['i1', 99],
      ['i7', 70],
      ['i8', 10],
    ]);
    const plan = railPlan({ order: order(12), pinned: null, lastPlayed, selected: null, room });
    expect(plan.capped).toBe(true);
    expect(plan.pinned).toEqual(['i0', 'i1', 'i2', 'i3']);
    // i1 is pinned already, so it doesn't count as recent.
    expect(plan.recent).toEqual(['i6', 'i7', 'i9']);
    expect(plan.hidden).toBe(12 - 7);
  });
  it('never plays a zero as a time played', () => {
    const plan = railPlan({ order: order(12), pinned: [], lastPlayed: new Map([['i4', 0]]), selected: null, room });
    expect(plan.recent).toEqual([]);
  });
  it('keeps the instance on screen in the rail, at the top of recent', () => {
    const lastPlayed = new Map([
      ['i6', 90],
      ['i7', 70],
      ['i9', 50],
    ]);
    const plan = railPlan({ order: order(12), pinned: null, lastPlayed, selected: 'i11', room });
    expect(plan.recent).toEqual(['i11', 'i6', 'i7']);
    const pinnedSelected = railPlan({ order: order(12), pinned: null, lastPlayed, selected: 'i2', room });
    expect(pinnedSelected.recent).toEqual(['i6', 'i7', 'i9']);
  });
});
