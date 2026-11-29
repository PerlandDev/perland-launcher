import { act, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderApp, sent } from '../../test/backend';
import { DataSharingDialog } from './DataSharingDialog';

const failure = { category: 'storage', code: 'disk_io', message: 'nope', fix: null, detail: null, params: {} };
const diskIo = "Couldn't read or write a launcher file.";

/** Intercept one backend command: `hold` parks it until `release`, `fail` rejects it. */
function intercept(backend: ReturnType<typeof renderApp>['backend'], command: string) {
  const handle = backend.handle;
  const control = { mode: 'pass' as 'pass' | 'hold' | 'fail', release: () => {} };
  vi.spyOn(backend, 'handle').mockImplementation((cmd, args) => {
    if (cmd !== command || control.mode === 'pass') return handle(cmd, args);
    if (control.mode === 'fail') return Promise.reject(failure);
    return new Promise((resolve) => (control.release = () => resolve(handle(cmd, args))));
  });
  return control;
}

const ask = { dataSharing: 'ask' } as const;

it('asks with the changed line, and Escape does not close it', async () => {
  const onAnswered = vi.fn();
  const { user } = renderApp(<DataSharingDialog open onAnswered={onAnswered} />, ask);
  expect(await screen.findByRole('alertdialog', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(screen.getByText(/We've changed how this works/)).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.getByRole('alertdialog', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(onAnswered).not.toHaveBeenCalled();
});

it('saves the answer and says so', async () => {
  const onAnswered = vi.fn();
  const { user, calls } = renderApp(<DataSharingDialog open onAnswered={onAnswered} />, ask);
  await user.click(await screen.findByRole('button', { name: "Don't share" }));
  await vi.waitFor(() => expect(onAnswered).toHaveBeenCalledTimes(1));
  expect(sent(calls, 'settings_set')).toEqual([expect.objectContaining({ settings: expect.objectContaining({ anonymousData: 'dontShare' }) })]);
});

it('stays open and shows why when saving fails', async () => {
  const onAnswered = vi.fn();
  const { user, backend } = renderApp(<DataSharingDialog open onAnswered={onAnswered} />, ask);
  const save = intercept(backend, 'settings_set');
  save.mode = 'fail';
  await user.click(await screen.findByRole('button', { name: 'Share anonymous data' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(diskIo);
  expect(screen.getByRole('alertdialog', { name: 'Help us make Perland better?' })).toBeInTheDocument();
  expect(onAnswered).not.toHaveBeenCalled();
});

it('saves once for a double click', async () => {
  const onAnswered = vi.fn();
  const { user, calls, backend } = renderApp(<DataSharingDialog open onAnswered={onAnswered} />, ask);
  const save = intercept(backend, 'settings_set');
  save.mode = 'hold';
  await user.dblClick(await screen.findByRole('button', { name: 'Share anonymous data' }));
  expect(sent(calls, 'settings_set')).toHaveLength(1);
  await act(async () => save.release());
  await vi.waitFor(() => expect(onAnswered).toHaveBeenCalledTimes(1));
  expect(sent(calls, 'settings_set')).toEqual([expect.objectContaining({ settings: expect.objectContaining({ anonymousData: 'share' }) })]);
});
