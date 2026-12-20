import { useId, useState, type FormEvent } from 'react';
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
const MODE_HINT = {
  version: 'newInstance.modeVersionHint',
  link: 'newInstance.packLinkHint',
  file: 'newInstance.mrpackHint',
  import: 'newInstance.modeImportHint',
} as const;

/** `link` arrives from a perland:// link; `file` is a .mrpack dropped on the window. */
export function NewInstance({ link, file }: { link?: string; file?: string }) {
  const { t } = useTranslation();
  const hintId = useId();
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
      wide
      title={t('newInstance.title')}
      onBack={() => navigate({ name: 'home', id: null })}
      actions={
        <Button icon={<Search />} onClick={() => navigate({ name: 'browse', kind: 'modpack' })}>
          {t('browse.browseModpacks')}
        </Button>
      }
    >
      <div className="new-instance settings-card">
        {/* Where the instance comes from: the standard choice keys, each with its glyph and what it does. */}
        <fieldset className="source-list">
          <legend className="sr-only">{t('newInstance.title')}</legend>
          <div className="source-keys">
            {(['version', 'link', 'file', 'import'] as const).map((m) => {
              const Icon = MODE_ICON[m];
              return (
                <label key={m} className="seg source-seg" data-checked={mode === m ? '' : undefined}>
                  <input type="radio" name="new-instance-mode" className="sr-only" aria-describedby={`${hintId}-${m}`} checked={mode === m} onChange={() => setMode(m)} />
                  <span className="source-slot" aria-hidden>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="source-text">
                    <span className="source-name">{t(MODE_LABEL[m])}</span>
                    {/* Out of the key's name, so it stays "Pick a version": the radio is described by it instead. */}
                    <span id={`${hintId}-${m}`} className="source-hint" aria-hidden>
                      {t(MODE_HINT[m])}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="new-instance-body">
          <div className="grid gap-6">
            {mode === 'version' && (
              <form onSubmit={submit} className="new-version-form grid gap-6">
                <Field label={t('newInstance.name')}>
                  <input className="field-input" value={name} placeholder={fallbackName} maxLength={64} onChange={(e) => setName(e.target.value)} />
                </Field>
                <VersionFields choice={choice} className="contents" />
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
