import type { Instance } from '../../ipc/schema';
import { Marquee } from '../../art/Marquee';
import { artSeed } from '../../art/seed';
import { useInstanceArt, useInstances } from '../../state/queries';
import { lastInstance } from '../../state/route';

/** Glass (Personalize, off by default): the instance on Home, or the one the player last opened, lies behind the whole
 *  window, dimmed and still, and the chrome over it is tinted glass (`[data-backdrop]` in app.css). It is a picture
 *  behind the interface, never part of it, so it is hidden from assistive tech and takes no pointer. */
export function GlassBackdrop({
  instance: shown = null,
  variant = 'window',
  moving = false,
}: {
  instance?: string | null;
  variant?: 'window' | 'dialog';
  /** The art drifts, as Home's own does (a dialog's copy over Home), so the glass never looks frozen over moving hills. */
  moving?: boolean;
}) {
  const instances = useInstances().data?.instances ?? [];
  const wanted = shown ?? lastInstance();
  const instance = instances.find((i) => i.id === wanted) ?? instances[0];
  if (!instance) return null;
  return <Backdrop instance={instance} variant={variant} moving={moving} />;
}

/** `dialog`: the same art in a dialog's own frame, under its tint (`.dialog-glass`), so a dialog is glass over the art
 *  as the rail is, never over the page's words. */
function Backdrop({ instance, variant, moving }: { instance: Instance; variant: 'window' | 'dialog'; moving: boolean }) {
  const art = useInstanceArt(instance.id);
  return (
    <div className={variant === 'dialog' ? 'dialog-glass' : 'glass-backdrop'} aria-hidden="true">
      <Marquee
        seed={artSeed(instance)}
        attract={moving}
        dimmed
        banner={art.data?.banner ?? null}
        focus={instance.bannerFocus}
        zoom={instance.bannerZoom}
        edges={instance.bannerEdges}
        aspect={instance.bannerAspect}
        className="absolute inset-0"
      />
    </div>
  );
}
