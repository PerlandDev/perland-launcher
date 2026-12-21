import { describe, expect, it } from 'vitest';
import { matcher, showsFilter } from './filterMatch';

describe('showsFilter', () => {
  it('waits for a list longer than a screenful', () => {
    expect(showsFilter(0)).toBe(false);
    expect(showsFilter(12)).toBe(false);
    expect(showsFilter(13)).toBe(true);
  });
});

describe('matcher', () => {
  it('lets everything through while nothing is typed', () => {
    expect(matcher('')('Sodium')).toBe(true);
    expect(matcher('   ')('Sodium')).toBe(true);
  });

  it('finds a part of a name, whatever its case', () => {
    expect(matcher('SOD')('sodium-fabric-0.5.8.jar')).toBe(true);
    expect(matcher('lith')('Sodium')).toBe(false);
  });

  it('ignores accents on either side', () => {
    expect(matcher('nandu')('Ñandú Lib')).toBe(true);
    expect(matcher('ÑANDÚ')('nandu-lib.jar')).toBe(true);
  });

  it('trims what was typed, and matches any of the texts given', () => {
    expect(matcher('  create ')(null, 'mods/create.jar')).toBe(true);
    expect(matcher('create')(undefined, 'Flywheel')).toBe(false);
  });
});
