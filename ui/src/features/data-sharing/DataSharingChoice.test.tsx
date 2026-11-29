import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { WHAT_IS_SENT } from '../../state/privacy';
import { renderApp, sent } from '../../test/backend';
import { DataSharingChoice } from './DataSharingChoice';

const changedText = /We've changed how this works/;

it('offers share and don\'t share with equal weight', () => {
  renderApp(<DataSharingChoice onChoose={() => {}} />);
  const share = screen.getByRole('button', { name: 'Share anonymous data' });
  const dont = screen.getByRole('button', { name: "Don't share" });
  expect(share.className).toBe(dont.className);
  for (const button of [share, dont]) {
    expect(button).not.toHaveAttribute('aria-pressed');
    expect(button).not.toHaveFocus();
  }
});

it('says what changed only when asked to', () => {
  const { unmount } = renderApp(<DataSharingChoice onChoose={() => {}} />);
  expect(screen.queryByText(changedText)).not.toBeInTheDocument();
  unmount();
  renderApp(<DataSharingChoice changed onChoose={() => {}} />);
  expect(screen.getByText(changedText)).toBeInTheDocument();
});

it('calls back with the answer', async () => {
  const onChoose = vi.fn();
  const { user } = renderApp(<DataSharingChoice onChoose={onChoose} />);
  await user.click(screen.getByRole('button', { name: 'Share anonymous data' }));
  expect(onChoose).toHaveBeenLastCalledWith('share');
  await user.click(screen.getByRole('button', { name: "Don't share" }));
  expect(onChoose).toHaveBeenLastCalledWith('dontShare');
});

it('links to everything that is sent', async () => {
  const { user, calls } = renderApp(<DataSharingChoice onChoose={() => {}} />);
  await user.click(screen.getByRole('button', { name: "See everything that's sent" }));
  await waitFor(() => expect(sent(calls, 'plugin:opener|open_url')).toEqual([expect.objectContaining({ url: WHAT_IS_SENT })]));
});

it('keeps keyboard focus and ignores clicks while an answer is being saved', async () => {
  const onChoose = vi.fn();
  const { user, rerender, qc } = renderApp(<DataSharingChoice onChoose={onChoose} />);
  const share = screen.getByRole('button', { name: 'Share anonymous data' });
  share.focus();
  rerender(
    <QueryClientProvider client={qc}>
      <DataSharingChoice busy onChoose={onChoose} />
    </QueryClientProvider>,
  );
  expect(share).toHaveFocus();
  expect(share).toHaveAttribute('aria-disabled', 'true');
  expect(share).not.toBeDisabled();
  await user.click(share);
  await user.click(screen.getByRole('button', { name: "Don't share" }));
  expect(onChoose).not.toHaveBeenCalled();
});
