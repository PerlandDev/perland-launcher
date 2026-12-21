import { cloneElement, useId, type ReactElement } from 'react';

type InputProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean };

/** A label above, the control, then a hint or an error. The child input gets the ids it needs. */
export function Field({
  label,
  hint,
  error,
  fix,
  alert = false,
  children,
}: {
  label: string;
  hint?: string | null;
  error?: string | null;
  /** What to do about the error, read out with it (inside the same note). */
  fix?: string | null;
  /** Announce the error the moment it appears, for an error that comes back from a request rather than from typing. */
  alert?: boolean;
  children: ReactElement<InputProps>;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="field grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, {
        id,
        'aria-describedby': note ? noteId : undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {note && (
        <p id={noteId} role={error && alert ? 'alert' : undefined} className={error ? 'text-sm text-coral' : 'text-sm text-ink-dim'}>
          {note}
          {error && fix && <span className="block text-ink-dim">{fix}</span>}
        </p>
      )}
    </div>
  );
}
