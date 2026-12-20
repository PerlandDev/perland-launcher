import type { i18n as I18n } from 'i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { commands } from '../../ipc/commands';
import { describeError } from '../../ipc/errors';
import type { AppInfo, Channel, UpdateState } from '../../ipc/schema';
import { qk, useUpdate } from '../../state/queries';
import { pushError } from '../../state/toasts';
import { useUpdateBusy } from '../../state/updateBusy';
import { Button } from '../../ui/Button';
import { ArrowUp, Check, Clock, Download, Lock, Reload, WarningDiamond } from '../../ui/Icon';
import type { ComponentType, SVGProps } from 'react';
import { Meter } from '../../ui/Meter';
import { useSingleFlight } from '../../ui/useSingleFlight';
import { releaseNotesData } from '../whats-new/notes';
import { WhatsNewDialog } from '../whats-new/WhatsNewDialog';

/** The readout's glyph for each state. Blue while an update is on its way (checking, downloading, ready), coral when it
 *  failed; on this screen lime marks only the chosen channel. */
const GLYPH: Record<UpdateState['state'], ComponentType<SVGProps<SVGSVGElement>>> = {
  off: Lock,
  idle: Clock,
  checking: Reload,
  downloading: Download,
  ready: ArrowUp,
  up_to_date: Check,
  failed: WarningDiamond,
};

/** The launcher's readout: the state's glyph in its slot, the state in words, and what to do about it at its end. */
function Readout({ state, children, actions }: { state: UpdateState; children: ReactNode; actions?: ReactNode }) {
  const Glyph = GLYPH[state.state];
  return (
    <div className="update-readout" data-state={state.state}>
      <span className="update-slot" aria-hidden>
        <Glyph className="h-6 w-6" />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">{children}</div>
      {actions && <div className="update-actions">{actions}</div>}
    </div>
  );
}

/** The state in words, and the way forward when there is one. The percent is not here: it ticks,
 *  and this is the live region, so a screen reader hears each state once rather than every percent. */
function statusText(i18n: I18n, state: UpdateState, version: string): { line: string; fix: string | null } {
  const t = i18n.t;
  switch (state.state) {
    case 'off':
      return { line: t('settings.updates.off'), fix: null };
    case 'idle':
      return { line: t('settings.updates.idle'), fix: null };
    case 'checking':
      return { line: t('settings.updates.checking'), fix: null };
    case 'downloading':
      return { line: t('settings.updates.downloading'), fix: null };
    case 'ready':
      return { line: t('settings.updates.ready', { version: state.version }), fix: null };
    case 'up_to_date':
      return { line: t('settings.updates.upToDate', { version }), fix: null };
    case 'failed': {
      // The error's own words: a download that failed its safety check is not "couldn't check".
      const { message, fix } = describeError(i18n, state.error);
      return { line: message, fix };
    }
  }
}

/** Every version's release notes, behind a raised key: the way back to what the launch dialog showed, and in a dev
 *  build the only way in (it lists the notes not released yet under Next update). */
function WhatsNew() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('settings.updates.whatsNew')}</Button>
      <WhatsNewDialog open={open} groups={releaseNotesData.groups} all={null} onClose={() => setOpen(false)} />
    </>
  );
}

/** Settings → Launcher updates (spec §4.5). Nothing here is lit: these and About's buttons are all
 *  raised, so no two primaries compete. Blue is progress; lime is only the channel you're on. */
export function LauncherUpdates({
  appInfo,
  choice,
  onChannel,
}: {
  appInfo: AppInfo;
  choice: Channel | null;
  onChannel: (channel: Channel) => void;
}) {
  const { t, i18n } = useTranslation();
  const update = useUpdate();
  const queryClient = useQueryClient();
  const busy = useUpdateBusy();
  const once = useSingleFlight();
  const ids = useId();
  const state: UpdateState = update.data ?? { state: appInfo.build === 'dev' ? 'off' : 'idle' };
  const run = (action: () => Promise<unknown>) => once((done) => void action().catch(pushError).finally(done));

  if (appInfo.build === 'dev') {
    return (
      <section className="settings-card" aria-labelledby="updates-heading">
        <h2 id="updates-heading" className="text-lg font-bold">
          {t('settings.updates.title')}
        </h2>
        <Readout state={{ state: 'off' }}>
          <p className="font-semibold">{t('settings.updates.off')}</p>
          <p className="text-sm text-ink-dim">{t('settings.updates.current', { version: appInfo.version })}</p>
        </Readout>
        <div>
          <WhatsNew />
        </div>
      </section>
    );
  }
  const channel: Channel = choice ?? (appInfo.build === 'beta' ? 'beta' : 'stable');
  const hint =
    channel === 'stable' && appInfo.build === 'beta'
      ? t('settings.updates.stableFromBeta')
      : t(channel === 'beta' ? 'settings.updates.betaHint' : 'settings.updates.stableHint');
  const working = state.state === 'checking' || state.state === 'downloading';
  const ready = state.state === 'ready';
  const { line, fix } = statusText(i18n, state, appInfo.version);
  const percent = state.state === 'downloading' ? state.percent : null;
  const hintId = `${ids}-hint`;
  const busyId = `${ids}-busy`;
  const channelId = `${ids}-channel`;
  return (
    <section className="settings-card" aria-labelledby="updates-heading">
      <h2 id="updates-heading" className="text-lg font-bold">
        {t('settings.updates.title')}
      </h2>
      <Readout
        state={state}
        actions={
          <>
            {ready && (
              <Button
                disabled={busy}
                aria-describedby={busy ? busyId : undefined}
                onClick={() => run(() => commands.updateRestart())}
              >
                {t('settings.updates.restart')}
              </Button>
            )}
            <Button
              icon={<Reload />}
              disabled={working}
              onClick={() => run(async () => queryClient.setQueryData(qk.update, await commands.updateCheck()))}
            >
              {t('settings.updates.check')}
            </Button>
          </>
        }
      >
        <p role="status" className="font-semibold">
          {line}
        </p>
        {fix && <p className="text-sm text-ink-dim">{fix}</p>}
        {state.state !== 'up_to_date' && <p className="text-sm text-ink-dim">{t('settings.updates.current', { version: appInfo.version })}</p>}
        {percent != null && (
          <div className="mt-1 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <Meter value={percent / 100} label={t('settings.updates.downloading')} />
            </div>
            <span className="tabular text-sm font-semibold" aria-hidden>
              {t('settings.updates.percent', { percent })}
            </span>
          </div>
        )}
        {ready && busy && (
          <p id={busyId} className="text-sm text-ink-dim">
            {t('settings.updates.busy')}
          </p>
        )}
      </Readout>
      {/* The channel is a smaller choice than the state: its name and what it means, then two keys at their own width. */}
      <fieldset className="update-channel" aria-labelledby={channelId} aria-describedby={hintId}>
        <div className="grid min-w-0 gap-0.5">
          <span id={channelId} className="text-sm font-semibold">
            {t('settings.updates.channel')}
          </span>
          <p id={hintId} className="text-sm text-ink-dim">
            {hint}
          </p>
        </div>
        <div className="flex gap-2">
          {(['stable', 'beta'] as const).map((value) => (
            <label key={value} className="seg" data-checked={channel === value ? '' : undefined}>
              <input
                type="radio"
                name="update-channel"
                className="sr-only"
                checked={channel === value}
                onChange={() => onChannel(value)}
              />
              {t(value === 'beta' ? 'settings.updates.beta' : 'settings.updates.stable')}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <WhatsNew />
      </div>
    </section>
  );
}
