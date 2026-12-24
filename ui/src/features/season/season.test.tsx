import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { renderApp } from '../../test/backend';
import { forceSeason, seasonOn, useSeason } from './season';
import * as sprites from './sprites';
import { clearance, readStage } from './stage';

const day = (iso: string) => new Date(`${iso}T12:00:00`);

describe('seasonOn', () => {
  it.each([
    ['2026-10-23', null],
    ['2026-10-24', 'halloween'],
    ['2026-10-31', 'halloween'],
    ['2026-11-01', null],
    ['2026-12-19', null],
    ['2026-12-20', 'christmas'],
    ['2026-12-31', 'christmas'],
    ['2027-01-06', 'christmas'],
    ['2027-01-07', null],
  ])('%s is %s', (date, season) => expect(seasonOn(day(date))).toBe(season));
});

describe('useSeason', () => {
  afterEach(() => vi.useRealTimers());

  it('takes the decorations up and down while the launcher stays open', () => {
    forceSeason(undefined);
    vi.useFakeTimers({ now: day('2027-01-06') });
    const { result } = renderHook(() => useSeason());
    expect(result.current).toBe('christmas');
    act(() => void vi.advanceTimersByTime(24 * 3600_000));
    expect(result.current).toBeNull();
  });
});

describe('the sprites', () => {
  const all = Object.entries(sprites).flatMap(([name, value]) => {
    const list = typeof value === 'function' ? (name === 'flakesOf' ? sprites.flakesOf('#ffffff') : []) : [value].flat(2);
    return list.map((sprite, i) => [`${name} ${i}`, sprite] as const);
  });

  it.each(all)('%s is a full rectangle in its palette', (_, { rows, palette }) => {
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    for (const letter of rows.join('')) if (letter !== '.') expect(Object.keys(palette)).toContain(letter);
  });
});

describe('the stage', () => {
  /** A 1000 × 600 screen with one key, one notice and Home's name on the art. */
  function setUp(extra = '', more: Record<string, DOMRect> = {}) {
    document.body.innerHTML = `<main><div class="marquee"></div>
      <div id="notice" style="background-color: rgb(20, 20, 20)"><p>New</p></div>
      <button id="key" style="background-color: rgb(40, 40, 40)">Play</button>${extra}</main>`;
    const boxes: Record<string, DOMRect> = { notice: new DOMRect(300, 200, 200, 100), key: new DOMRect(700, 500, 100, 50), ...more };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.tagName === 'MAIN' ? new DOMRect(70, 40, 1000, 600) : (boxes[this.id] ?? new DOMRect(0, 0, 0, 0));
    });
  }
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('keeps clear of whole boxes, not only of their words', () => {
    setUp();
    const { sky, holes, frame } = readStage(true);
    expect(sky).toBe(true);
    expect(frame).toMatchObject({ x: 76, y: 45 });
    expect(holes.map((r) => [r.x, r.y, r.width, r.height])).toEqual(expect.arrayContaining([[300, 200, 200, 100], [700, 500, 100, 50]]));
  });

  it('goes on behind a dialog, which lies over it', () => {
    setUp('<dialog open></dialog>');
    expect(readStage(true).sky).toBe(true);
    // Over Glass a dialog carries its own dimmed copy of the art, which is no running game.
    setUp('<dialog open><div class="marquee" data-dimmed="true"></div></dialog>');
    expect(readStage(true).sky).toBe(true);
  });

  it('has no sky off Home or while a game has the screen', () => {
    setUp();
    expect(readStage(false).sky).toBe(false);
    setUp('<div class="marquee" data-dimmed="true"></div>');
    expect(readStage(true)).toMatchObject({ sky: false, holes: [] });
  });

  it("keeps clear of the instance's logo", () => {
    setUp('<span class="icon-plate" id="logo"><img alt=""></span>', { logo: new DOMRect(100, 400, 72, 72) });
    expect(readStage(true).holes.map((r) => [r.x, r.y, r.width, r.height])).toContainEqual([88, 388, 96, 96]);
  });

  it('goes on behind Activity, whose own words and keys lie over it', () => {
    setUp('<div class="activity-drawer" id="drawer"><button id="play">Play</button><p id="log">Log</p></div>', {
      drawer: new DOMRect(76, 46, 990, 590),
      play: new DOMRect(900, 55, 140, 50),
    });
    const { sky, holes } = readStage(true);
    expect(sky).toBe(true);
    expect(holes.some((r) => r.x === 76 || r.x === 900)).toBe(false);
  });

  it('tells when Activity covers the whole screen, so nothing peeks out over its top edge', () => {
    setUp('<div class="activity-drawer"></div>');
    expect(readStage(true).covered).toBe(false);
    setUp('<div class="activity-drawer" data-full=""></div>');
    expect(readStage(true).covered).toBe(true);
    expect(readStage(false).covered).toBe(true);
  });

  it('thins snow out as it nears a box', () => {
    const holes = [new DOMRect(100, 100, 50, 50)];
    expect(clearance(holes, 120, 120)).toBe(0);
    expect(clearance(holes, 95, 120)).toBe(0);
    expect(clearance(holes, 88, 120)).toBeLessThan(clearance(holes, 80, 120));
    expect(clearance(holes, 10, 10)).toBe(1);
    expect(clearance([], 10, 10)).toBe(1);
  });
});

describe('the layer', () => {
  const layer = () => document.querySelector('.season-scene');

  it('decorates the launcher in season, hidden from assistive tech', async () => {
    forceSeason('christmas');
    renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    expect(layer()).toHaveAttribute('data-season', 'christmas');
    expect(layer()).toHaveAttribute('aria-hidden', 'true');
  });

  it('is not there out of season', async () => {
    renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    expect(layer()).toBeNull();
  });

  it('goes as soon as the player turns it off in Personalize', async () => {
    forceSeason('halloween');
    const { user } = renderApp(<App />);
    await screen.findByRole('heading', { name: 'Asalith Fields' });
    expect(layer()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /^Personalize/ }));
    const group = await screen.findByRole('group', { name: 'Seasonal decorations' });
    await user.click(group.querySelector<HTMLInputElement>('input:not(:checked)')!);
    await waitFor(() => expect(layer()).toBeNull());
  });
});
