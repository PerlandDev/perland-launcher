import type { SVGProps } from 'react';

// Full screen and its way back, on the same 24px pixel grid as pixelarticons (which has neither): four corner brackets
// pointing out, or pointing in.
const OUT = 'M3 3h7v2H5v5H3zM14 3h7v7h-2V5h-5zM3 14h2v5h5v2H3zM19 14h2v7h-7v-2h5z';
const IN = 'M8 3h2v7H3V8h5zM14 3h2v5h5v2h-7zM3 14h7v7H8v-5H3zM14 14h7v2h-5v5h-2z';

export function EnterFullScreen(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d={OUT} />
    </svg>
  );
}

export function LeaveFullScreen(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d={IN} />
    </svg>
  );
}
