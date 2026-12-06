import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { markFriendsHintSeen } from '../../state/friendsHintSeen';
import { Button } from '../../ui/Button';

/** Home's one-time hint over the friends key (spec 2026-12-06): what the key does, Not now, and Show me, which opens it.
 *  Either answer, or the key itself, puts it away for good. It takes no focus: it is read where it stands, before the key. */
export function FriendsHint({ kind, onShow }: { kind: 'invite' | 'play'; onShow: () => void }) {
  const { t } = useTranslation();
  const title = useId();
  return (
    <div role="group" aria-labelledby={title} className="friends-hint">
      <h2 id={title} className="font-bold">
        {t('together.hintTitle')}
      </h2>
      <p className="text-sm text-ink-dim">{kind === 'invite' ? t('together.hintInvite') : t('together.hintPlay')}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={markFriendsHintSeen}>
          {t('together.hintLater')}
        </Button>
        <Button
          onClick={() => {
            markFriendsHintSeen();
            onShow();
          }}
        >
          {t('together.hintShow')}
        </Button>
      </div>
    </div>
  );
}
