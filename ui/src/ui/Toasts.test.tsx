import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LauncherError } from '../ipc/schema';
import { clearToasts, pushError, pushNotice } from '../state/toasts';
import { renderWithProviders } from '../test/render';
import { Toasts } from './Toasts';

const internal: LauncherError = {
  category: 'game',
  code: 'internal',
  message: 'Something unexpected happened',
  fix: null,
  detail: 'thread panicked at launch.rs:42',
  params: {},
};

afterEach(() => {
  act(() => clearToasts());
  vi.useRealTimers();
});

describe('Toasts', () => {
  it('shows an error’s details on request and copies them for support', async () => {
    const { user } = renderWithProviders(<Toasts />);
    act(() => pushError(internal));
    const toast = screen.getByText('Something unexpected went wrong.').closest('li') as HTMLElement;
    expect(within(toast).queryByText('thread panicked at launch.rs:42')).toBeNull();
    await user.click(within(toast).getByRole('button', { name: 'Details' }));
    expect(within(toast).getByText('thread panicked at launch.rs:42')).toBeInTheDocument();
    await user.click(within(toast).getByRole('button', { name: 'Copy details' }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain('Something unexpected went wrong.');
    expect(copied).toContain('internal');
    expect(copied).toContain('thread panicked at launch.rs:42');
  });

  it('has no Details key for an error without details', () => {
    renderWithProviders(<Toasts />);
    act(() => pushError({ ...internal, detail: null }));
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy details' })).toBeNull();
  });

  it('keeps an error until it is dismissed, while a notice goes by itself', () => {
    vi.useFakeTimers();
    renderWithProviders(<Toasts />);
    act(() => {
      pushError(internal);
      pushNotice({ title: 'Diagnostics saved' });
    });
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByText('Diagnostics saved')).toBeNull();
    expect(screen.getByText('Something unexpected went wrong.')).toBeInTheDocument();
  });
});
