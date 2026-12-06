import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { taskLabel } from "../../ipc/errors";
import type { Instance } from "../../ipc/schema";
import {
  closeActivity,
  openActivity,
  setActivityHeight,
  setPlaySlot,
  toggleFullActivity,
  useActivity,
} from "../../state/activity";
import { isCrash } from "../../state/exit";
import { useInstances } from "../../state/queries";
import { useActiveIds, useLog, useRun } from "../../state/runStore";
import { formatBytes, formatCount } from "../../ui/format";
import { EnterFullScreen, LeaveFullScreen } from "../../ui/FullScreenIcon";
import { Close, Terminal } from "../../ui/Icon";
import { Meter } from "../../ui/Meter";
import { CrashCard } from "./CrashCard";
import { DiscordLink } from "./DiscordLink";
import { LogView } from "./LogView";
import { UpdateNote } from "./UpdateNote";

function InstanceActivity({ instance }: { instance: Instance }) {
  const { t, i18n } = useTranslation();
  const run = useRun(instance.id);
  const lines = useLog(instance.id);
  const exit = run.lastExit;
  const showExit = exit && (exit.error || isCrash(exit));
  // Only phases that move files get a meter: checking and asking download nothing.
  const progress =
    run.state === "queued" ||
    run.state === "syncing" ||
    run.state === "preparing"
      ? run.progress
      : null;
  return (
    <div className="activity-body flex min-h-0 flex-1 flex-col gap-4">
      {showExit && <CrashCard instance={instance} exit={exit} lines={lines} />}
      {progress && (
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-semibold">
              {taskLabel(i18n, progress.task)}
            </span>
            <span className="tabular text-sm text-ink-dim">
              {t("play.files", {
                count: progress.total,
                done: formatCount(progress.done, i18n.language),
                total: formatCount(progress.total, i18n.language),
              })}
              {progress.bytes > 0 &&
                ` · ${formatBytes(progress.bytes, i18n.language)}`}
            </span>
          </div>
          <Meter
            value={progress.total > 0 ? progress.done / progress.total : 0}
            label={taskLabel(i18n, progress.task)}
          />
        </div>
      )}
      <LogView lines={lines} />
    </div>
  );
}

/** The smallest a dragged drawer gets, and the room it always leaves above itself (px). */
const MIN_HEIGHT = 192;
const HEADROOM = 48;
/** One arrow-key step of the resize handle (px). */
const KEY_STEP = 32;

/** Room the drawer may take inside `main`, which is its offset parent. */
function bounds(drawer: HTMLElement | null): [number, number] {
  const room = drawer?.parentElement?.clientHeight ?? 0;
  return [MIN_HEIGHT, Math.max(MIN_HEIGHT, room - HEADROOM)];
}

const clamp = (value: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, value));

/** The drawer's top edge: drag it, or use the arrow keys, to make Activity taller or shorter. Double-click goes full
 *  screen. It is a window splitter, so it speaks as a separator with a value. */
function ResizeHandle({ drawer }: { drawer: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation();
  const drag = useRef<{ y: number; height: number } | null>(null);
  const now = () => drawer.current?.getBoundingClientRect().height ?? MIN_HEIGHT;
  const [min, max] = bounds(drawer.current);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, height: now() };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setActivityHeight(clamp(drag.current.height + drag.current.y - event.clientY, bounds(drawer.current)));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const range = bounds(drawer.current);
    const next =
      event.key === 'ArrowUp' ? now() + KEY_STEP
      : event.key === 'ArrowDown' ? now() - KEY_STEP
      : event.key === 'Home' ? range[0]
      : event.key === 'End' ? range[1]
      : null;
    if (next === null) return;
    event.preventDefault();
    setActivityHeight(clamp(next, range));
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('activity.resize')}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(drawer.current ? now() : min)}
      title={t('activity.resize')}
      tabIndex={0}
      className="activity-grip"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={toggleFullActivity}
      onKeyDown={onKeyDown}
    />
  );
}

/** The two quiet keys at the window's foot, where the Activity bar used to be: Activity (on Home, or while something
 *  runs) at the left, a ready update and Discord at the right. On Home they sit on laminate plates over the art. */
function ActivityCorner({ home }: { home: boolean }) {
  const { t } = useTranslation();
  const activity = useActivity();
  const active = useActiveIds();
  const showKey = !activity.open && (home || active.length > 0);
  return (
    <>
      {showKey && (
        <button type="button" className="corner-key activity-key" title={t("activity.open")} onClick={() => openActivity()}>
          <Terminal aria-hidden />
          {t("activity.title")}
          {active.length > 0 && <span className="tabular text-lime">{active.length}</span>}
        </button>
      )}
      <div className="activity-corner-end">
        <UpdateNote />
        <DiscordLink />
      </div>
    </>
  );
}

/** Activity: what's downloading, what the game prints, and why it stopped. It rises over the screen on laminate (the
 *  version plate's 12% see-through), as a drawer the player drags taller or shorter, or over the whole screen. While it
 *  covers Home, Play docks in its bar (`playSlot`), so the one lit button is never hidden. */
export function ActivityDrawer({ home = false }: { home?: boolean }) {
  const { t } = useTranslation();
  const activity = useActivity();
  const active = useActiveIds();
  const listing = useInstances();
  const drawer = useRef<HTMLElement>(null);
  const instances = listing.data?.instances ?? [];
  const focusId = activity.focus ?? active[0] ?? instances[0]?.id ?? null;
  const focus = instances.find((i) => i.id === focusId) ?? null;
  const tabs = instances.filter(
    (i) => active.includes(i.id) || i.id === focusId,
  );
  const fullLabel = t(activity.full ? "activity.leaveFullScreen" : "activity.fullScreen");

  return (
    <>
      {activity.open && (
        <section
          ref={drawer}
          aria-label={t("activity.title")}
          className="activity-drawer"
          data-full={activity.full ? "" : undefined}
          style={activity.full || activity.height === null ? undefined : { height: activity.height }}
          onKeyDown={(event) => {
            // Escape closes Activity, unless a dialog or menu inside it takes the key first.
            if (event.key !== "Escape" || event.defaultPrevented) return;
            if (event.target instanceof Element && event.target.closest("dialog, [role='menu']")) return;
            closeActivity();
          }}
        >
          {!activity.full && <ResizeHandle drawer={drawer} />}
          <div className="activity-head">
            <button
              type="button"
              className="activity-icon-key"
              aria-label={fullLabel}
              aria-pressed={activity.full}
              title={fullLabel}
              onClick={toggleFullActivity}
            >
              {activity.full ? <LeaveFullScreen /> : <EnterFullScreen />}
            </button>
            {/* Hide sits beside full screen, so the player docks, undocks and closes without moving the pointer. */}
            <button
              type="button"
              className="activity-icon-key"
              aria-label={t("activity.close")}
              title={t("activity.close")}
              onClick={closeActivity}
            >
              <Close aria-hidden />
            </button>
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              {t("activity.title")}
              {active.length > 0 && <span className="badge text-lime">{active.length}</span>}
            </h2>
            {tabs.length > 1 && (
              <div role="group" aria-label={t("activity.instances")} className="flex min-w-0 gap-1">
                {tabs.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    aria-pressed={i.id === focusId}
                    className="activity-tab"
                    onClick={() => openActivity(i.id)}
                  >
                    {i.name}
                  </button>
                ))}
              </div>
            )}
            <span className="flex-1" />
            {home && <div ref={setPlaySlot} className="activity-play" />}
          </div>
          {focus ? (
            <InstanceActivity instance={focus} />
          ) : (
            <p className="activity-body text-ink-dim">{t("activity.empty")}</p>
          )}
        </section>
      )}
      <ActivityCorner home={home} />
    </>
  );
}
