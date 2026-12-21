// Whether the system asks for less motion. CSS handles transitions and animations (styles.css); this is for motion
// started from script: chessground's piece animation and smooth scrolling.
export function prefersReducedMotion(): boolean {
  return typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Smooth scrolling unless less motion is asked for. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
