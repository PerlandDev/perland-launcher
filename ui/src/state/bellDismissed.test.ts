import { beforeEach, expect, it } from 'vitest';
import { dismissBellRow, readBellDismissed, resetBellDismissed } from './bellDismissed';

beforeEach(() => resetBellDismissed());

it('remembers the closed rows across launches', () => {
  dismissBellRow('medal:first-game:1');
  expect(readBellDismissed().has('medal:first-game:1')).toBe(true);
  resetBellDismissed({ keepStored: true });
  expect(readBellDismissed().has('medal:first-game:1')).toBe(true);
});

it('keeps only the newest closed rows, so the list never grows without end', () => {
  for (let i = 0; i < 250; i++) dismissBellRow(`news:inv:${i}`);
  const kept = readBellDismissed();
  expect(kept.size).toBe(200);
  expect(kept.has('news:inv:249')).toBe(true);
  expect(kept.has('news:inv:0')).toBe(false);
});

it('still closes the row for this session when storage is blocked', () => {
  localStorage.setItem('perland.bellDismissed', 'not json');
  expect(readBellDismissed().size).toBe(0);
  dismissBellRow('update:1.2.0');
  expect(readBellDismissed().has('update:1.2.0')).toBe(true);
});
