import { useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { ChevronDown } from './Icon';
import { DialogGlass } from './dialogGlass';

/** A native modal <dialog>: focus is trapped, Escape closes, focus returns to the opener. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
  description,
  describedBy,
  back,
  role,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** One line under the title that says what the dialog is for; it describes the dialog. */
  description?: string;
  /** The id of a line inside the body that describes the dialog, when it has no `description` of its own. */
  describedBy?: string;
  /** A step this dialog came from: a back key leads the title, like a screen's. */
  back?: { label: string; onBack: () => void };
  /** `alertdialog` for one that asks a question and can't be put off. */
  role?: 'dialog' | 'alertdialog';
  /** False for a question only an answer settles: Escape does nothing, and a close the browser forces anyway
   *  (Chromium closes a modal on a second Escape even after `cancel` was prevented) opens it again. */
  dismissible?: boolean;
  children?: ReactNode;
  /** The keys under the body; none when the body carries its own (a form step with its buttons). */
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const glass = useContext(DialogGlass);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    // The browser gives focus back only from close() on a dialog still in the page. Most dialogs are dropped from
    // the tree when they close (`{removing && <Dialog open …>}`), and `open` turning false removes the body (and its
    // focus) first, so the opener is remembered here and given focus back, unless closing put focus somewhere else.
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      const now = document.activeElement;
      const lost = !now || now === document.body || !now.isConnected || dialog.contains(now);
      if (lost && opener?.isConnected) opener.focus();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      role={role}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : describedBy}
      onClose={() => {
        // The browser queues this event: StrictMode's second effect run has opened the dialog again by the time it lands.
        const dialog = ref.current;
        if (!open || dialog?.open) return;
        if (!dismissible) {
          dialog?.showModal();
          return;
        }
        onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
    >
      {open && (
        <>
          {glass}
          {back ? (
            // The key sits in the padding's edge, so its glyph lines up with the body's text, as on a screen.
            <div className="-ml-2 flex items-center gap-2">
              <Button variant="ghost" size="icon" aria-label={back.label} title={back.label} onClick={back.onBack} icon={<ChevronDown className="rotate-90" />} />
              <h2 id={titleId} className="text-lg font-bold">
                {title}
              </h2>
            </div>
          ) : (
            <h2 id={titleId} className="text-lg font-bold">
              {title}
            </h2>
          )}
          {description && (
            <p id={descriptionId} className="mt-2 text-ink-dim">
              {description}
            </p>
          )}
          {children && <div className="mt-2 text-ink-dim">{children}</div>}
          {actions != null && <div className="dialog-actions mt-6 flex justify-end gap-3">{actions}</div>}
        </>
      )}
    </dialog>
  );
}
