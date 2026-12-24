import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Marquee } from '../../art/Marquee';
import { useInstances, useSettings } from '../../state/queries';
import { lastInstance } from '../../state/route';
import { GlassBackdrop } from '../glass/GlassBackdrop';
import { HeroCopy } from '../home/Home';
import { Rail } from '../rail/Rail';
import { TitleBar } from '../titlebar/TitleBar';

/** The window the preview draws, in CSS pixels, before it is scaled to the room it has. */
const WIDTH = 1120;
const HEIGHT = 700;

/** The whole launcher in miniature, on the player's own Home: the title bar, the rail, their picture, the instance's
 *  name and Play. It is made of the real parts, so every choice shows in it exactly as it will look. A picture of the
 *  launcher, never a second one: it takes no click and no focus, and assistive tech meets one line that says what it is. */
export function LauncherPreview() {
  const { t } = useTranslation();
  const instances = useInstances().data?.instances ?? [];
  const settings = useSettings().data;
  const instance = instances.find((i) => i.id === lastInstance()) ?? instances[0] ?? null;
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / WIDTH);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const wide = settings?.railExpanded ?? false;
  return (
    <figure className="launcher-preview">
      <div ref={frame} className="launcher-preview-frame" role="img" aria-label={t('personalize.previewHint')}>
        <div className="launcher-preview-window" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})` }} inert aria-hidden="true">
          {settings?.glass && <GlassBackdrop instance={instance?.id ?? null} />}
          <div className="grid h-full grid-rows-[2.75rem_1fr]" data-backdrop={settings?.glass ? 'home' : undefined}>
            <TitleBar still />
            <div className={`grid min-h-0 ${wide ? 'grid-cols-[15rem_minmax(0,1fr)]' : 'grid-cols-[4.5rem_minmax(0,1fr)]'}`}>
              <Rail stillOn={instance?.id ?? null} />
              <div className="relative min-h-0 overflow-clip">
                {instance ? <HeroCopy instance={instance} /> : <Marquee seed="perland" attract={false} className="absolute inset-0" />}
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="text-sm text-ink-dim" aria-hidden="true">
        {t('personalize.previewHint')}
      </figcaption>
    </figure>
  );
}
