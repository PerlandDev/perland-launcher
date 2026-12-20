import { createContext, type ReactNode } from 'react';

/** Glass (Personalize): what lies behind every dialog's panel while Glass is on, the instance's art blurred and tinted as
 *  the rail is over it (`GlassBackdrop` with `variant="dialog"`, given by the app's shell). Null while Glass is off, and
 *  wherever no shell gives one (tests, first run): the dialog is its solid panel then. */
export const DialogGlass = createContext<ReactNode>(null);
