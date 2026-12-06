import { describe, expect, it } from 'vitest';
import type { ServerPackChange, ServerPackMod, ServerPackView } from '../../ipc/schema';
import { applyChoices, goesToServer, onServerRows, packState, removable, undoable } from './serverPackRules';

const change = (op: string, name: string, dependency = false): ServerPackChange => ({
  op,
  name,
  file: `mods/${name.toLowerCase()}.pw.toml`,
  projectId: null,
  versionId: null,
  versionNumber: null,
  dependency,
  requiredBy: dependency ? ['Create'] : [],
  paths: [`mods/${name.toLowerCase()}.pw.toml`],
});

const mod = (name: string): ServerPackMod => ({
  file: `mods/${name.toLowerCase()}.pw.toml`,
  name,
  filename: `${name}.jar`,
  side: 'both',
  projectId: null,
  versionNumber: '1.0',
  iconUrl: null,
  removable: true,
});

const view = (over: Partial<ServerPackView> = {}): ServerPackView => ({
  editable: true,
  tenantId: 't',
  stack: 's',
  waiting: [],
  onServer: [],
  others: [],
  warnings: [],
  behind: false,
  stale: false,
  undeployed: false,
  head: null,
  ...over,
});

describe('server pack rules', () => {
  it('a mod goes to the server unless the server cannot use it', () => {
    expect(goesToServer({ kind: 'mod', serverSide: 'required' })).toBe(true);
    expect(goesToServer({ kind: 'mod', serverSide: 'optional' })).toBe(true);
    expect(goesToServer({ kind: 'mod', serverSide: 'unknown' })).toBe(true);
    expect(goesToServer({ kind: 'mod', serverSide: 'unsupported' })).toBe(false);
    expect(goesToServer({ kind: 'shader', serverSide: 'required' })).toBe(false);
    expect(goesToServer({ kind: 'resource_pack', serverSide: 'required' })).toBe(false);
  });

  it('what the server runs leaves out the mods waiting to be removed', () => {
    const v = view({ waiting: [change('remove', 'Jade')], onServer: [mod('Balm'), mod('Jade')] });
    expect(onServerRows(v).map((m) => m.name)).toEqual(['Balm']);
  });

  it('a dependency is taken back with the mod that needs it, not on its own', () => {
    expect(undoable(change('add', 'Create'))).toBe(true);
    expect(undoable(change('add', 'Flywheel', true))).toBe(false);
    expect(undoable(change('remove', 'Jade'))).toBe(true);
  });

  it('only a requested add can be kept on this computer instead', () => {
    expect(removable(change('add', 'Create'))).toBe(true);
    expect(removable(change('add', 'Flywheel', true))).toBe(false);
    expect(removable(change('remove', 'Jade'))).toBe(false);
  });

  it('the plate says what to do next', () => {
    expect(packState(view())).toBe('clean');
    expect(packState(view({ waiting: [change('add', 'Create')] }))).toBe('waiting');
    expect(packState(view({ waiting: [change('add', 'Create')], behind: true }))).toBe('behind');
    expect(packState(view({ waiting: [change('add', 'Create')], stale: true }))).toBe('stale');
    expect(packState(view({ editable: false }))).toBe('readOnly');
  });

  it('Apply now is offered only while the server runs', () => {
    expect(applyChoices('online')).toEqual(['next_restart', 'now']);
    expect(applyChoices('sleeping')).toEqual(['next_restart']);
    expect(applyChoices(null)).toEqual(['next_restart']);
  });
});

it('asks to apply again when the last deploy failed', () => {
  expect(packState(view({ undeployed: true }))).toBe('undeployed');
  // Changes still waiting go first: one Apply sends them all.
  expect(packState(view({ undeployed: true, waiting: [change('add', 'A')] }))).toBe('waiting');
});
