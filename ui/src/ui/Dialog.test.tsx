import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';
import { DialogGlass } from './dialogGlass';

it('puts a back key before the title when the dialog has a step to go back to', async () => {
  const onBack = vi.fn();
  render(
    <Dialog open onClose={() => {}} title="Adjust the background" back={{ label: 'Back', onBack }}>
      body
    </Dialog>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Adjust the background', hidden: true });
  const back = screen.getByRole('button', { name: 'Back', hidden: true });
  // It leads the title row.
  expect(back.compareDocumentPosition(screen.getByRole('heading', { name: 'Adjust the background', hidden: true })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(dialog).toContainElement(back);
  await userEvent.click(back);
  expect(onBack).toHaveBeenCalledOnce();
});

it('has no back key otherwise', () => {
  render(<Dialog open onClose={() => {}} title="Change image" />);
  expect(screen.queryByRole('button', { name: 'Back', hidden: true })).toBeNull();
});

it('stays dismissible by default: Escape and a native close both call onClose', () => {
  const onClose = vi.fn();
  render(<Dialog open onClose={onClose} title="Ordinary" />);
  const dialog = screen.getByRole('dialog', { name: 'Ordinary', hidden: true });
  const cancel = new Event('cancel', { cancelable: true });
  fireEvent(dialog, cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => (dialog as HTMLDialogElement).close());
  expect(onClose).toHaveBeenCalledTimes(2);
});

it('stays open under StrictMode, whose close event arrives after the dialog opened again', () => {
  const onClose = vi.fn();
  render(
    <StrictMode>
      <Dialog open onClose={onClose} title="Developer" />
    </StrictMode>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Developer', hidden: true });
  expect(dialog).toHaveAttribute('open');
  // A browser queues `close`, so it lands once the second effect run has opened the dialog again.
  onClose.mockClear();
  fireEvent(dialog, new Event('close'));
  expect(onClose).not.toHaveBeenCalled();
});

it('lays the glass the shell gives behind its panel, and nothing without it', () => {
  const { rerender } = render(
    <DialogGlass.Provider value={<span data-testid="glass" />}>
      <Dialog open onClose={() => {}} title="Glass">
        Body
      </Dialog>
    </DialogGlass.Provider>,
  );
  expect(within(screen.getByRole('dialog')).getByTestId('glass')).toBeInTheDocument();
  rerender(
    <Dialog open onClose={() => {}} title="Glass">
      Body
    </Dialog>,
  );
  expect(screen.queryByTestId('glass')).toBeNull();
});

/** A key that opens a dialog. `mount` drops the dialog from the tree on close, as menus and lists do
 *  (`{removing && <Dialog open …>}`); otherwise it stays and `open` turns false. */
function Opener({ mount }: { mount: boolean }) {
  const [open, setOpen] = useState(false);
  const dialog = (
    <Dialog open={open} onClose={() => setOpen(false)} title="Rename" actions={<button onClick={() => setOpen(false)}>Cancel</button>}>
      <input aria-label="Name" />
    </Dialog>
  );
  return (
    <>
      <button onClick={() => setOpen(true)}>More options</button>
      <button>Next</button>
      {mount ? open && dialog : dialog}
    </>
  );
}

it.each([
  ['dropped from the tree', true],
  ['kept with open false', false],
])('gives focus back to the key that opened it when it closes (%s)', async (_, mount) => {
  const user = userEvent.setup();
  render(<Opener mount={mount} />);
  const opener = screen.getByRole('button', { name: 'More options' });
  await user.click(opener);
  act(() => screen.getByRole('textbox', { name: 'Name', hidden: true }).focus());
  fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('cancel', { cancelable: true }));
  expect(opener).toHaveFocus();
  await user.click(opener);
  await user.click(screen.getByRole('button', { name: 'Cancel', hidden: true }));
  expect(opener).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
});

it('leaves focus alone when closing moved it somewhere on purpose', async () => {
  const user = userEvent.setup();
  function Moves() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <input aria-label="Elsewhere" id="elsewhere" />
        {open && (
          <Dialog open onClose={() => setOpen(false)} title="Go">
            <button
              onClick={() => {
                document.getElementById('elsewhere')!.focus();
                setOpen(false);
              }}
            >
              Go there
            </button>
          </Dialog>
        )}
      </>
    );
  }
  render(<Moves />);
  await user.click(screen.getByRole('button', { name: 'Open' }));
  await user.click(screen.getByRole('button', { name: 'Go there', hidden: true }));
  expect(screen.getByRole('textbox', { name: 'Elsewhere' })).toHaveFocus();
});
