import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Menu, type MenuHandle } from './Menu';

it('shows a disabled item but never chooses it, and the arrow keys skip it', async () => {
  const user = userEvent.setup();
  const [first, off, last] = [vi.fn(), vi.fn(), vi.fn()];
  render(
    <Menu
      label="More options"
      items={[
        { label: 'Off', onSelect: off, disabled: true },
        { label: 'First', onSelect: first },
        { label: 'Last', onSelect: last },
      ]}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'More options' }));
  expect(screen.getByRole('menuitem', { name: 'Off' })).toBeDisabled();
  expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(screen.getByRole('menuitem', { name: 'Last' })).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(first).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: 'More options' }));
  await user.click(screen.getByRole('menuitem', { name: 'Off' }));
  expect(off).not.toHaveBeenCalled();
});

it('takes focus into a floating menu once it shows, so its keys work (a right-click opens it)', async () => {
  // A browser won't focus an element under `visibility: hidden`, as a floating menu is while it measures; jsdom would.
  const focus = HTMLElement.prototype.focus;
  const spy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) {
    if (this.closest<HTMLElement>('[role="menu"]')?.style.visibility === 'hidden') return;
    focus.call(this, options);
  });
  try {
    const user = userEvent.setup();
    const menu = createRef<MenuHandle>();
    render(
      <>
        <button type="button">Cabinet</button>
        <Menu ref={menu} label="More for Cabinet" trigger={false} items={[{ label: 'First', onSelect: () => {} }, { label: 'Second', onSelect: () => {} }]} />
      </>,
    );
    const cabinet = screen.getByRole('button', { name: 'Cabinet' });
    act(() => cabinet.focus());
    act(() => menu.current!.openAt({ x: 40, y: 120 }));
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Second' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(cabinet).toHaveFocus();
  } finally {
    spy.mockRestore();
  }
});
