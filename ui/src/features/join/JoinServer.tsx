import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import { isLauncherError } from '../../ipc/errors';
import { inviteCanonical, isInviteLink } from '../../ipc/inviteLink';
import type { Instance, JoinPreview, LauncherError } from '../../ipc/schema';
import {
  recordYourServer,
  useInstances,
  useInviteFromLink,
  useJoinAdd,
  useJoinPreview,
  useJoinTrust,
  useServerLink,
  useServerRelink,
} from '../../state/queries';
import { navigate } from '../../state/route';
import { gameLine, versionWord } from '../servers-list/labels';
import { useLinkSuggestions } from '../servers-list/yours';
import { Button } from '../../ui/Button';
import { copyText } from '../../ui/copyText';
import { ErrorCard } from '../../ui/ErrorCard';
import { Field } from '../../ui/Field';
import { Copy, WarningDiamond } from '../../ui/Icon';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { loaderName } from '../home/labels';
import { InviteOnly } from '../servers/InviteOnly';
import { savedServerName } from '../servers/serverName';
import { AutoUpdateSwitch, TrustFacts } from '../trust/TrustFacts';
import { ServerCard } from './ServerCard';
import { FormActions } from '../../ui/ActionRow';

const notAnInvite: LauncherError = {
  category: 'pack',
  code: 'invite_link_invalid',
  message: "That isn't a Perland invite link",
  fix: null,
  detail: null,
  params: {},
};

/** "Fabric" for the Engine's `fabric`; an unknown loader as the Engine spells it. */
function loaderLabel(kind: string): string {
  return kind === 'fabric' || kind === 'quilt' || kind === 'forge' || kind === 'neoforge' ? loaderName(kind) : kind;
}

/** The loader a server instance gets, as the core decides it: none without a modpack, and
 *  `vanilla` is none. */
function serverLoader(preview: JoinPreview): string | null {
  const loader = preview.pack ? (preview.game.loader?.trim().toLowerCase() ?? '') : '';
  return loader && loader !== 'vanilla' ? loader : null;
}

/** Whether linking would move `instance` to another Minecraft version or loader (a loader update
 *  alone keeps worlds working). */
function changesGame(instance: Instance, preview: JoinPreview): boolean {
  return (
    (preview.game.version !== null && preview.game.version !== instance.game.minecraft) ||
    serverLoader(preview) !== (instance.game.loader?.kind ?? null)
  );
}

/** Confirm a server before adding it (or before moving an instance to a new link, or linking a
 *  vanilla or imported instance to it). Nothing is written until the button. */
export function JoinServer({ invite, relinkFor, linkFor }: { invite: string; relinkFor?: string; linkFor?: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const listing = useInstances();
  const [draft, setDraft] = useState(invite);
  const [link, setLink] = useState(invite.trim());
  const valid = isInviteLink(link);
  // The canonical spelling keys the cache, so every spelling of one link shares an entry.
  const canonical = valid ? (inviteCanonical(link) ?? link) : '';
  const preview = useJoinPreview(canonical);
  // Once the server is on screen: the trust step, when its modpack would install on this computer.
  const trust = useJoinTrust(canonical, preview.data !== undefined, relinkFor ?? linkFor);
  const prompt = trust.data ?? null;
  const [autoChoice, setAutoChoice] = useState<boolean | null>(null);
  const autoUpdate = autoChoice ?? prompt?.autoUpdate ?? true;
  const resolve = useInviteFromLink();
  const add = useJoinAdd({ inline: true });
  const relink = useServerRelink(relinkFor ?? '', { inline: true });
  const linkTo = useServerLink(linkFor ?? '', { inline: true });
  const target = relinkFor ? (listing.data?.instances.find((i) => i.id === relinkFor) ?? null) : null;
  const linking = linkFor ? (listing.data?.instances.find((i) => i.id === linkFor) ?? null) : null;
  const asking = relinkFor !== undefined || linkFor !== undefined || !valid;
  // Linking or relinking, a signed-in player can pick one of their own servers instead of pasting its link.
  const suggestions = useLinkSuggestions(target ?? linking);
  const data = preview.data;
  const oldName = target?.server?.name ?? target?.name ?? '';
  // The saved name was cut to the core's limit; the preview's is whole. Compare them cut alike.
  const mismatch = data && target && savedServerName(data.name).trim().toLowerCase() !== oldName.trim().toLowerCase();
  const address = isLauncherError(preview.error) && preview.error.code === 'invite_unsupported' ? preview.error.params.address : undefined;
  const busy = add.isPending || relink.isPending || linkTo.isPending;
  // Nothing is added until the launcher knows whether the step applies.
  const trustReady = trust.isSuccess;
  const gameMove =
    data && linking && data.game.version && changesGame(linking, data) ? { version: versionWord(t, data.game.version), loader: serverLoader(data) } : null;

  const checkLink = (next: string) => {
    setAutoChoice(null);
    add.reset();
    relink.reset();
    linkTo.reset();
    setLink(next);
  };
  const check = (event: FormEvent) => {
    event.preventDefault();
    const next = draft.trim();
    resolve.reset();
    if (!next || isInviteLink(next)) {
      checkLink(next);
      return;
    }
    // A server's copied modpack link stands for its invite: show that instead. Anything else is not an invite.
    resolve.mutate(next, {
      onSuccess: (invite) => {
        if (invite) setDraft(invite);
        checkLink(invite ?? next);
      },
      onError: () => checkLink(''),
    });
  };
  const suggest = (invite: string) => {
    resolve.reset();
    setDraft(invite);
    checkLink(invite);
  };
  // Every way this screen succeeds (a new instance, the one that already joins, a relink, a link) tells Your servers the
  // player joined, quietly: signed out it does nothing, and it never holds up opening Home.
  const joined = () => {
    const invite = inviteCanonical(link) ?? link;
    recordYourServer(qc, () => commands.yourServersJoined(invite));
  };
  const open = (id: string) => {
    joined();
    navigate({ name: 'home', id });
  };
  const go = () => {
    if (!data || busy || !trustReady) return;
    // The step's answer goes with the add or link: trusting is pressing this button.
    const answer = prompt ? autoUpdate : undefined;
    if (relinkFor) relink.mutate({ link, autoUpdate: answer }, { onSuccess: () => open(relinkFor) });
    else if (linkFor) linkTo.mutate({ link, autoUpdate: answer }, { onSuccess: () => open(linkFor) });
    else if (data.existing && !prompt) open(data.existing);
    else add.mutate({ link, autoUpdate: answer }, { onSuccess: (instance) => instance && open(instance.id) });
  };
  const label = relinkFor
    ? prompt
      ? t('trust.trustAndUse')
      : t('join.useLink')
    : linkFor
      ? busy
        ? t('join.linking')
        : prompt
          ? t('trust.trustAndLink')
          : t('join.link')
      : data?.existing
        ? prompt
          ? t('trust.trustAndOpen')
          : t('join.open')
        : busy
          ? t('join.adding')
          : prompt
            ? t('trust.trustAndAdd')
            : t('join.add');
  // Back and Cancel both return to where the link was going: the instance being linked, or Home.
  const leave = () => navigate({ name: 'home', id: relinkFor ?? linkFor ?? null });
  const title = relinkFor ? t('join.relinkTitle') : linkFor ? t('join.linkTitle') : t('join.title');

  return (
    <ScreenFrame title={title} onBack={leave} wide={Boolean(data && prompt)}>
      {/* Like Settings: the link in a card on top; once a server is on screen, it and its notes on one side and what
          joining installs on the other, side by side when the page is wide enough (app.css, .join-page). */}
      <div className="join-page">
        {asking && (
          <section className="settings-card join-link" aria-label={t('join.linkLabel')}>
          <form onSubmit={check} noValidate className="flex flex-wrap items-end gap-3">
            {/* The field takes what room there is, up to 28rem; in a narrow window the check key wraps under it. */}
            <div className="min-w-0 max-w-[28rem] flex-[1_1_18rem]">
              <Field label={t('join.linkLabel')}>
                <input
                  className="field-input w-full"
                  type="url"
                  inputMode="url"
                  spellCheck={false}
                  value={draft}
                  placeholder={t('join.linkPlaceholder')}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </Field>
            </div>
            {/* Until a server is on screen, checking the link is the act; then the screen's own button is. */}
            <Button type="submit" variant={data ? 'secondary' : 'primary'} disabled={!draft.trim() || resolve.isPending}>
              {t('join.check')}
            </Button>
          </form>
        {(relinkFor || linkFor) && suggestions.length > 0 && (
          <div className="grid gap-2">
            <h2 id="link-suggestions" className="text-sm font-semibold">
              {t('join.suggestions')}
            </h2>
            <ul aria-labelledby="link-suggestions" className="flex flex-wrap gap-3">
              {suggestions.map((card) => (
                <li key={card.token}>
                  <Button
                    disabled={busy}
                    aria-pressed={card.invite !== null && inviteCanonical(card.invite) === inviteCanonical(link)}
                    onClick={() => card.invite && suggest(card.invite)}
                  >
                    <span className="link-suggestion-name font-semibold">{card.name}</span>
                    <span className="text-sm text-ink-dim">{gameLine(t, card)}</span>
                    {card.relation !== 'followed' && <span className="text-sm text-ink-dim">· {t(`servers.yours.${card.relation}`)}</span>}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
          </section>
        )}
        {resolve.isError && <ErrorCard error={resolve.error} />}
        {link && !valid && <ErrorCard error={notAnInvite} />}
        {preview.isError && (
          <ErrorCard
            error={preview.error}
            actions={
              address ? (
                <Button icon={<Copy />} onClick={() => void copyText(address)}>
                  {t('join.copyAddress')}
                </Button>
              ) : undefined
            }
          />
        )}
        {data && (
          <div className="join-board" data-pair={prompt ? '' : undefined}>
            <div className="join-side">
        <ServerCard preview={data} />
        {data.whitelisted && <InviteOnly />}
        {mismatch && (
          <p role="alert" className="flex items-start gap-2 font-semibold">
            <WarningDiamond className="mt-0.5 h-5 w-5 flex-none text-coral" aria-hidden />
            {t('join.mismatch', { new: data.name, old: oldName })}
          </p>
        )}
        {gameMove && (
          <p role="alert" className="flex items-start gap-2 font-semibold">
            <WarningDiamond className="mt-0.5 h-5 w-5 flex-none text-coral" aria-hidden />
            {gameMove.loader
              ? t('join.linkVersion', { version: gameMove.version, loader: loaderLabel(gameMove.loader) })
              : t('join.linkVersionVanilla', { version: gameMove.version })}
          </p>
        )}
        {linkFor && <p>{t('join.linkNote')}</p>}
            </div>
        {prompt && (
          <section className="settings-card" aria-labelledby="trust-heading">
            <h2 id="trust-heading" className="text-lg font-bold">
              {t('trust.title', { name: prompt.name })}
            </h2>
            <TrustFacts prompt={prompt} />
            <AutoUpdateSwitch checked={autoUpdate} onChange={setAutoChoice} />
          </section>
        )}
          </div>
        )}
        {data && trust.isError && <ErrorCard error={trust.error} />}
        {add.isError && <ErrorCard error={add.error} />}
        {relink.isError && <ErrorCard error={relink.error} />}
        {linkTo.isError && <ErrorCard error={linkTo.error} />}
        {/* Cancel is always here, so a link that fails (or a deep link the player didn't mean) has a way out. */}
        <FormActions className="items-center gap-4">
          {data && !relinkFor && !linkFor && !data.existing && <p className="text-sm text-ink-dim">{t('join.note')}</p>}
          <Button onClick={leave}>{t('common.cancel')}</Button>
          {data && (
            <Button variant="primary" size="lg" disabled={busy || !trustReady} onClick={go}>
              {label}
            </Button>
          )}
        </FormActions>
      </div>
    </ScreenFrame>
  );
}
