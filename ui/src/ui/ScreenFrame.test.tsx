import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';
import { ScreenFrame } from './ScreenFrame';

it('goes back with the back key, which names its shortcut', async () => {
  const onBack = vi.fn();
  render(<ScreenFrame title="Settings" onBack={onBack}>{null}</ScreenFrame>);
  const back = screen.getByRole('button', { name: 'Back' });
  expect(back).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowLeft');
  await userEvent.click(back);
  expect(onBack).toHaveBeenCalledOnce();
});

it('goes back on Alt+Left', async () => {
  const onBack = vi.fn();
  render(<ScreenFrame title="Settings" onBack={onBack}>{null}</ScreenFrame>);
  await userEvent.keyboard('{Alt>}{ArrowLeft}{/Alt}');
  expect(onBack).toHaveBeenCalledOnce();
});

it('leaves Alt+Left alone in a text field, where it moves the caret', async () => {
  const onBack = vi.fn();
  render(
    <ScreenFrame title="Settings" onBack={onBack}>
      <input aria-label="Name" />
    </ScreenFrame>,
  );
  await userEvent.click(screen.getByRole('textbox', { name: 'Name' }));
  await userEvent.keyboard('{Alt>}{ArrowLeft}{/Alt}');
  expect(onBack).not.toHaveBeenCalled();
});

it('leaves Alt+Left alone while a dialog is open over the screen', async () => {
  const onBack = vi.fn();
  render(
    <ScreenFrame title="Settings" onBack={onBack}>
      <Dialog open title="Remove" onClose={() => {}} actions={<button type="button">OK</button>} />
    </ScreenFrame>,
  );
  await userEvent.keyboard('{Alt>}{ArrowLeft}{/Alt}');
  expect(onBack).not.toHaveBeenCalled();
});

it('has no back key or shortcut without somewhere to go', async () => {
  render(<ScreenFrame title="Home">{null}</ScreenFrame>);
  expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
});

// A visually hidden radio is `position: absolute`, so it belongs to its nearest positioned ancestor. If that sits
// outside the scroller, focusing the radio scrolls the shell's `main` instead and drags the whole screen off (#121).
it('keeps a hidden control positioned inside its scroller, so focusing it scrolls the screen and not the shell', () => {
  render(
    <ScreenFrame title="Settings">
      <label className="seg">
        <input type="radio" className="sr-only" aria-label="Custom size" />
        Custom size
      </label>
    </ScreenFrame>,
  );
  const radio = screen.getByRole('radio', { name: 'Custom size' });
  const scroller = radio.closest('.overflow-auto');
  const containingBlock = radio.parentElement?.closest('.relative, .absolute, .fixed, .sticky');
  expect(scroller).not.toBeNull();
  expect(containingBlock === scroller || scroller!.contains(containingBlock ?? null)).toBe(true);
});

it('centres its column, and lets a wide screen grow with the window', () => {
  const { unmount } = render(<ScreenFrame title="Settings">{<p>Body</p>}</ScreenFrame>);
  const header = screen.getByRole('heading', { name: 'Settings' }).closest('header')!;
  const column = screen.getByText('Body').parentElement!;
  // A form keeps its column (room for a row of tabs over a 42rem form), centred under its title, so an action at the
  // title's right ends near where the tabs do.
  expect(header).toHaveClass('mx-auto', 'max-w-[56rem]');
  expect(column).toHaveClass('mx-auto', 'max-w-[51rem]');
  unmount();

  render(<ScreenFrame title="Servers" wide>{<p>Cards</p>}</ScreenFrame>);
  expect(screen.getByRole('heading', { name: 'Servers' }).closest('header')).toHaveClass('mx-auto', 'max-w-[97rem]');
  expect(screen.getByText('Cards').parentElement).toHaveClass('mx-auto', 'max-w-[92rem]');
});

it('can put its actions on their own row under the title', () => {
  render(
    <ScreenFrame title="Mods & packs" wide actionsBelow actions={<button type="button">Add mods</button>}>
      {null}
    </ScreenFrame>,
  );
  const header = screen.getByRole('heading', { name: 'Mods & packs' }).closest('header')!;
  expect(header).toHaveClass('flex-col', 'items-start');
  // The actions come after the title, not beside it.
  const title = screen.getByRole('heading', { name: 'Mods & packs' });
  expect(title.compareDocumentPosition(screen.getByRole('button', { name: 'Add mods' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('can carry a row under the title, its actions ending just inside that row', () => {
  render(
    <ScreenFrame title="New instance" actions={<button type="button">Browse modpacks</button>} head={<div role="radiogroup" aria-label="Modes" />}>
      {null}
    </ScreenFrame>,
  );
  const header = screen.getByRole('heading', { name: 'New instance' }).closest('header')!;
  // The title row and the row under it share one block as wide as the wider of the two, so the actions end by the
  // row's end whatever its language, not at the column's edge.
  const block = screen.getByRole('radiogroup', { name: 'Modes' }).parentElement!;
  expect(header).toContainElement(block);
  expect(block).toHaveClass('w-fit');
  expect(block).toContainElement(screen.getByRole('button', { name: 'Browse modpacks' }));
});

it('wraps a long title onto a second line instead of cutting it short', () => {
  render(<ScreenFrame title="Usar un nuevo enlace de invitación">{null}</ScreenFrame>);
  const title = screen.getByRole('heading', { level: 1, name: 'Usar un nuevo enlace de invitación' });
  expect(title).not.toHaveClass('truncate');
  expect(title).toHaveClass('screen-title');
});
