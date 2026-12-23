import { useEffect, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { transitions as transitionsSchema, type CustomRoom, type Theme } from '../../ipc/schema';
import { FONTS, MADE_THEMES } from '../../state/appearance';
import { BACKGROUNDS, buttonsFor, deriveRoom, fitButtons, isHex, roomOk, type Swatch } from '../../state/customRoom';
import { useSettings } from '../../state/queries';
import { markPersonalizeSeen } from '../../state/personalizeSeen';
import { navigate } from '../../state/route';
import { Button } from '../../ui/Button';
import { Brush, WarningDiamond } from '../../ui/Icon';
import { PlayButton } from '../../ui/PlayButton';
import { ScreenFrame } from '../../ui/ScreenFrame';
import { ScreenLoading } from '../../ui/ScreenLoading';
import { useSettingsDraft } from '../settings/useSettingsDraft';
import { useSeason } from '../season/season';

// Personalize (spec 2026-11-25): everything about the look, behind the brush in the title bar. The room and the player's
// own room come first, then the text, the icons, the transitions and transparency. The button colour it offered beside
// a made room left on 2026-12-21: Customize theme picks the buttons' colour, so the screen had it twice.

/** The rooms added in this version, which carry a New tag. */
const NEW_ROOMS: readonly Theme[] = ['nether', 'end', 'cherry'];
const TRANSITIONS = transitionsSchema.options;
const OFF_ON = ['off', 'on'] as const;

/** One titled block of the screen. `radios` makes it a radio group, which names its options for assistive tech. */
function Section({ title, hint, radios, children }: { title: string; hint?: string; radios?: 'radiogroup' | 'group'; children: ReactNode }) {
  const id = useId();
  const Tag = radios ? 'fieldset' : 'section';
  const Head = radios ? 'legend' : 'h2';
  return (
    <Tag className="grid gap-3" role={radios ?? 'region'} aria-labelledby={id}>
      <div className="grid gap-1">
        <Head id={id} className="text-lg font-bold">
          {title}
        </Head>
        {hint && <p className="max-w-[65ch] text-sm text-ink-dim">{hint}</p>}
      </div>
      {children}
    </Tag>
  );
}

/** A segmented choice, as Settings has always drawn one. */
function Segments<T extends string>({ name, options, value, onChange, label }: { name: string; options: readonly T[]; value: T; onChange: (next: T) => void; label: (option: T) => ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <label key={option} className="seg" data-checked={value === option ? '' : undefined}>
          <input type="radio" name={name} className="sr-only" checked={value === option} onChange={() => onChange(option)} />
          {label(option)}
        </label>
      ))}
    </div>
  );
}

export function Personalize() {
  const { t } = useTranslation();
  const settings = useSettings();
  const { draft, edit } = useSettingsDraft();
  const data = draft ?? settings.data;
  const season = useSeason();
  // However the player got here, the brush in the title bar is no longer new to them.
  useEffect(markPersonalizeSeen, []);

  if (!data)
    return (
      <ScreenFrame title={t('personalize.title')} subtitle={t('personalize.subtitle')} wide onBack={() => navigate({ name: 'home', id: null })}>
        <ScreenLoading label={t('loading.settings')} onRetry={() => void settings.refetch()} />
      </ScreenFrame>
    );
  const room = data.customRoom;
  const own = data.theme === 'custom';
  const name = (swatch: Swatch) => `${t(`personalize.hues.${swatch.hue}`)}, ${t(`personalize.tones.${swatch.tone}`)}`;
  // A new background keeps the buttons when they still read on it, else takes the nearest that do.
  const pickBackground = (background: string) => edit({ customRoom: { background, buttons: fitButtons(background, room.buttons) } });
  const pickButtons = (buttons: string) => edit({ customRoom: { ...room, buttons } });

  return (
    <ScreenFrame title={t('personalize.title')} subtitle={t('personalize.subtitle')} wide onBack={() => navigate({ name: 'home', id: null })}>
      {/* Like the Profile, it grows with the window: once there is room the preview stands beside the choices and stays in
          view while they scroll (app.css, "Personalize"); narrower, it heads them as it always has. */}
      <div className="personalize pb-10">
        {/* The look applies at once, so the strip shows the choice being made rather than describing it. */}
        <div className="preview-strip">
          <div className="preview-play">
            <PlayButton state="idle" progress={null} onPlay={() => {}} onStop={() => {}} />
          </div>
          <Button>{t('personalize.previewButton')}</Button>
          <span className="flex items-center gap-2 text-sm font-semibold">
            <span className="h-2 w-2 flex-none bg-lime" aria-hidden />
            {t('personalize.previewRunning')}
          </span>
          <span className="text-sm text-ink-dim">{t('personalize.previewHint')}</span>
        </div>

        <div className="personalize-choices grid gap-10">
          <Section title={t('personalize.room')} hint={t('personalize.roomHint')} radios="radiogroup">
            <div className="swatch-keys swatch-keys-wide">
              {MADE_THEMES.map((theme) => (
                <label key={theme} className="swatch-key" data-checked={data.theme === theme ? '' : undefined}>
                  <input type="radio" name="room" className="sr-only" checked={data.theme === theme} onChange={() => edit({ theme })} />
                  <span className="swatch" data-swatch={theme} aria-hidden>
                    <span className="swatch-face" />
                    <span className="swatch-lamp" />
                  </span>
                  <span className="swatch-name">
                    {t(`personalize.rooms.${theme}`)}
                    {/* The space keeps the key's name "Nether New" rather than one word. */}
                    {NEW_ROOMS.includes(theme) && <> <span className="new-tag">{t('personalize.new')}</span></>}
                  </span>
                </label>
              ))}
            </div>
          </Section>

          {/* The player's own theme is not one of the made ones: one wide key below them makes it. It presses into its slot
              with the lime lamp while it is on, as a chosen theme does, and shows a sample of the colours it is mixed from,
              painted inline since it has no stylesheet block. */}
          <button type="button" className="swatch-key customize-key" aria-pressed={own} data-checked={own ? '' : undefined} onClick={() => edit({ theme: 'custom' })}>
            <Brush className="h-6 w-6 flex-none" aria-hidden />
            <span className="grid min-w-0 flex-1 gap-0.5 text-left">
              <span className="swatch-name">{t('personalize.customize')}</span>
              <span className="px-1 text-sm font-normal text-ink-dim">{t(own ? 'personalize.customizeOn' : 'personalize.customizeHint')}</span>
            </span>
            <span className="swatch customize-sample" style={ownSwatch(room)} aria-hidden>
              <span className="swatch-face" />
              <span className="swatch-lamp" />
            </span>
          </button>

          {own && (
            <Section title={t('personalize.yourColours')} hint={t('personalize.yourColoursHint')}>
              {!roomOk(room) && (
                <p className="flex items-start gap-2 text-sm font-semibold text-ink">
                  <WarningDiamond className="mt-0.5 h-4 w-4 flex-none text-coral" aria-hidden />
                  {t('personalize.oldColours')}
                </p>
              )}
              <Palette label={t('personalize.background')} name="room-background" swatches={BACKGROUNDS} value={room.background} onPick={pickBackground} nameOf={name} />
              <Palette label={t('personalize.buttons')} name="room-buttons" swatches={buttonsFor(room.background)} value={room.buttons} onPick={pickButtons} nameOf={name} />
            </Section>
          )}

          <Section title={t('settings.font')} radios="group">
            <Segments
              name="font"
              options={FONTS}
              value={data.font}
              onChange={(font) => edit({ font })}
              label={(font) => <span className={font === 'system' ? 'font-system' : 'font-hyperlegible'}>{t(font === 'system' ? 'settings.fontSystem' : 'settings.fontHyperlegible')}</span>}
            />
          </Section>

          <Section title={t('settings.iconShape')} radios="group">
            <Segments
              name="icon-shape"
              options={['square', 'round'] as const}
              value={data.iconShape}
              onChange={(iconShape) => edit({ iconShape })}
              label={(shape) => t(shape === 'square' ? 'settings.iconSquare' : 'settings.iconRound')}
            />
          </Section>

          <Section title={t('settings.transitions')} radios="group">
            <Segments name="transitions" options={TRANSITIONS} value={data.transitions} onChange={(transitions) => edit({ transitions })} label={(style) => t(`settings.transitionsOptions.${style}`)} />
          </Section>

          {/* Glass is off until the player turns it on: away from Home, the instance's art shows blurred through the
              chrome, tinted with the room ([data-backdrop] in app.css). Two keys like every other choice here; named
              Transparency, which says what it does without a line under it. */}
          <Section title={t('personalize.glass')} radios="group">
            <Segments name="glass" options={OFF_ON} value={data.glass ? 'on' : 'off'} onChange={(choice) => edit({ glass: choice === 'on' })} label={(choice) => t(choice === 'on' ? 'personalize.glassOn' : 'personalize.glassOff')} />
          </Section>

          {/* On until the player turns them off (owner's choice, 2026-12-23); without them their picture shows clean. */}
          <Section title={t('personalize.scanlines')} hint={t('personalize.scanlinesHint')} radios="group">
            <Segments name="scanlines" options={OFF_ON} value={data.scanlines ? 'on' : 'off'} onChange={(choice) => edit({ scanlines: choice === 'on' })} label={(choice) => t(choice === 'on' ? 'personalize.scanlinesOn' : 'personalize.scanlinesOff')} />
          </Section>

          {/* Offered only on the days it shows (owner's choice, 2026-12-22): the rest of the year it changes nothing in
              sight. What the player chose is kept for the next season. */}
          {season && <Section title={t('personalize.seasonal')} hint={t('personalize.seasonalHint')} radios="group">
            <Segments name="seasonal" options={OFF_ON} value={data.seasonal ? 'on' : 'off'} onChange={(choice) => edit({ seasonal: choice === 'on' })} label={(choice) => t(choice === 'on' ? 'personalize.glassOn' : 'personalize.glassOff')} />
          </Section>}

          {/* Many players count the language as part of the look; it lives in Settings, so say where and go there. */}
          <p className="text-sm text-ink-dim">
            {t('personalize.languageHint')}{' '}
            <button type="button" className="text-blue-ink underline underline-offset-4" onClick={() => navigate({ name: 'settings' })}>
              {t('personalize.languageLink')}
            </button>
          </p>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** One palette of the own theme: a radio group of colour chips, the chosen one pressed with the lime lamp. Each chip is
 *  named by its hue and tone, so a screen reader says more than a colour code. */
function Palette({ label, name, swatches, value, onPick, nameOf }: { label: string; name: string; swatches: readonly Swatch[]; value: string; onPick: (value: string) => void; nameOf: (swatch: Swatch) => string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className="grid gap-2">
      <span id={id} className="text-sm font-semibold">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {swatches.map((swatch) => (
          <label key={swatch.value} className="colour-chip" title={nameOf(swatch)} data-checked={value === swatch.value ? '' : undefined}>
            <input type="radio" name={name} className="sr-only" aria-label={nameOf(swatch)} checked={value === swatch.value} onChange={() => onPick(swatch.value)} />
            <span className="colour-chip-face" style={{ background: swatch.value }} aria-hidden />
          </label>
        ))}
      </div>
    </div>
  );
}

/** The own room's sample, painted from the two colours rather than from a stylesheet block: the same tokens a
 *  `[data-swatch]` block sets, on the sample itself. */
function ownSwatch(room: CustomRoom): Record<string, string> {
  const safe = isHex(room.background) && isHex(room.buttons) ? room : { background: '#101820', buttons: '#ff6ad5' };
  return Object.fromEntries(Object.entries(deriveRoom(safe)).map(([name, value]) => [`--color-${name}`, value]));
}
