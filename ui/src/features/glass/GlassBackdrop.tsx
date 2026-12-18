import type { Instance } from '../../ipc/schema';
import { Marquee } from '../../art/Marquee';
import { artSeed } from '../../art/seed';
import { useInstanceArt, useInstances } from '../../state/queries';
import { lastInstance } from '../../state/route';

/** Glass (Personalize, off by default): away from Home, the instance the player last opened lies behind the whole
 *  window, dimmed and still, and the chrome over it is tinted glass (`[data-backdrop]` in app.css). It is a picture
 *  behind the interface, never part of it, so it is hidden from assistive tech and takes no pointer. */
export function GlassBackdrop() {
  const instances = useInstances().data?.instances ?? [];
  const last = lastInstance();
  const instance = instances.find((i) => i.id === last) ?? instances[0];
  if (!instance) return null;
  return <Backdrop instance={instance} />;
}

function Backdrop({ instance }: { instance: Instance }) {
  const art = useInstanceArt(instance.id);
  return (
    <div className="glass-backdrop" aria-hidden="true">
      <Marquee
        seed={artSeed(instance)}
        attract={false}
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
