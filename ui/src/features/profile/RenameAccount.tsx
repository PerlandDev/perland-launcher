import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Account } from '../../ipc/schema';
import { useAccountMutations } from '../../state/queries';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ErrorCard } from '../../ui/ErrorCard';
import { Field } from '../../ui/Field';

/** A new player name for an offline account, like renaming an instance: the field, then Cancel and Save. It stays the
 *  same account, so its skins stay with it; a refused name (the rule, or another account's) shows here. */
export function RenameAccount({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(account.username);
  const { renameOffline } = useAccountMutations({ inline: true });
  const trimmed = name.trim();
  const save = () => {
    if (trimmed === account.username) return onClose();
    renameOffline.mutate({ uuid: account.uuid, name: trimmed }, { onSuccess: onClose });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('accounts.renameTitle', { name: account.username })}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={!trimmed || renameOffline.isPending} onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed) save();
        }}
      >
        <Field label={t('accounts.offlineName')} hint={t('accounts.renameHint')}>
          <input className="field-input" value={name} maxLength={16} spellCheck={false} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        {renameOffline.isError && <ErrorCard error={renameOffline.error} />}
      </form>
    </Dialog>
  );
}
