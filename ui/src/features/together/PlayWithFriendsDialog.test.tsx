import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { modrinthInstances } from '../../ipc/mockFree';
import type { Instance } from '../../ipc/schema';
import { PlayWithFriendsDialog } from './PlayWithFriendsDialog';

describe('PlayWithFriendsDialog', () => {
  it('keeps the modpack picked when the account check comes back after it opened', () => {
    const [instance] = modrinthInstances() as [Instance];
    const noop = () => {};
    const { rerender } = render(
      <PlayWithFriendsDialog instance={instance} online={{ ok: false, reason: 'checking' }} onPick={noop} onClose={noop} />,
    );
    expect(screen.getByRole('radio', { name: /Just share the modpack/ })).toBeChecked();
    rerender(<PlayWithFriendsDialog instance={instance} online={{ ok: true, free: true }} onPick={noop} onClose={noop} />);
    expect(screen.getByRole('radio', { name: /Play together online/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /Just share the modpack/ })).toBeChecked();
  });
});
