import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useCreateInstance } from '../../state/queries';
import { navigate } from '../../state/route';
import { Button } from '../../ui/Button';
import { ErrorCard } from '../../ui/ErrorCard';
import { Field } from '../../ui/Field';
import { Folder, Link, Package, Search, Upload } from '../../ui/Icon';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ImportForm } from './ImportForm';
import { PackFileForm, PackLinkForm } from './PackSource';
import { useVersionChoice } from './useVersionChoice';
import { VersionFields } from './VersionFields';
import { FormActions } from '../../ui/ActionRow';

type Mode = 'version' | 'link' | 'file' | 'import';

const MODE_LABEL = {
  version: 'newInstance.modeVersion',
  link: 'newInstance.packLink',
  file: 'newInstance.mrpack',
  import: 'newInstance.modeImport',
} as const;
const MODE_ICON = { version: Package, link: Link, file: Upload, import: Folder } as const;


/** `link` arrives from a perland:// link; `file` is a .mrpack dropped on the window. */
export function NewInstance({ link, file }: { link?: string; file?: string }) {
  const { t } = useTranslation();
  const choice = useVersionChoice();
  const [mode, setMode] = useState<Mode>(link ? 'link' : file ? 'file' : 'version');
  const [name, setName] = useState('');
  const create = useCreateInstance({ inline: true });
  const { minecraft: resolvedVersion } = choice.resolved;
  const fallbackName = resolvedVersion ? t('newInstance.namePlaceholder', { version: resolvedVersion }) : t('newInstance.namePlaceholderFallback');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { minecraft, loader, ready } = choice.resolved;
    if (!ready || !minecraft) return;
    create.mutate(
      { name: name.trim() || fallbackName, minecraft, loader },
      { onSuccess: (instance) => navigate({ name: 'home', id: instance.id }) },
    );
  };

  return (
    <ScreenFrame
      title={t('newInstance.title')}
      onBack={() => navigate({ name: 'home', id: null })}
      actions={
        <Button icon={<Search />} onClick={() => navigate({ name: 'browse', kind: 'modpack' })}>
          {t('browse.browseModpacks')}
        </Button>
      }
    >
      <div className="new-instance">
        {/* Where the instance comes from: four cards, each with what it does, side by side once they fit. */}
        {/* Where the instance comes from: the standard choice keys, each with its glyph. */}
        <fieldset className="grid gap-1.5">
          <legend className="sr-only">{t('newInstance.title')}</legend>
          <div className="source-keys">
            {(['version', 'link', 'file', 'import'] as const).map((m) => {
              const Icon = MODE_ICON[m];
              return (
                <label key={m} className="seg source-seg" data-checked={mode === m ? '' : undefined}>
                  <input type="radio" name="new-instance-mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                  <Icon aria-hidden className="h-4 w-4 flex-none" />
                  {t(MODE_LABEL[m])}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="new-instance-body">
          <div className="settings-card">
            {mode === 'version' && (
              <form onSubmit={submit} className="grid gap-8">
                <Field label={t('newInstance.name')}>
                  <input className="field-input" value={name} placeholder={fallbackName} maxLength={64} onChange={(e) => setName(e.target.value)} />
                </Field>
                <VersionFields choice={choice} />
                {create.isError && <ErrorCard error={create.error} />}
                <FormActions>
                  <Button onClick={() => navigate({ name: 'home', id: null })}>{t('common.cancel')}</Button>
                  <Button type="submit" variant="primary" size="lg" disabled={!choice.resolved.ready || create.isPending}>
                    {create.isPending ? t('newInstance.creating') : t('newInstance.create')}
                  </Button>
                </FormActions>
              </form>
            )}
            {mode === 'link' && <PackLinkForm initial={link} />}
            {mode === 'file' && <PackFileForm initial={file} />}
            {mode === 'import' && <ImportForm />}
          </div>
        </div>
      </div>
    </ScreenFrame>
  );
}
