import type { Settings } from "../settings/model";
import type { Display, Mode } from "./state";
export function dimensions(mode: Mode, s: Settings, d: Display | undefined, viewport: number) {
  const inset = d?.inset ?? 0;
  const idle = Math.max(s.width, (d?.cutout ?? 0) + 12);
  const wide = mode === "expanded" || mode === "drop";
  const compact = mode === "compact" || mode === "activity";
  const width = wide ? s.panelWidth : compact ? Math.max(idle, 288) : idle;
  const height = wide
    ? s.panelHeight + inset
    : compact
      ? 54 + inset
      : Math.max(s.height, inset + 22);
  return {
    width: Math.min(width, viewport, d?.width ?? Infinity),
    height: Math.min(height, d?.height ?? Infinity),
    borderBottomLeftRadius: Math.min(s.radius, height / 2),
    borderBottomRightRadius: Math.min(s.radius, height / 2),
  };
}
// Trace one side from the desktop into the base and mirror it. The idle
// profile spans 42% of the height above its inflection and 54% below it.
// Taller panels ease into a vertical run before the lower corner.
export function contour(width: number, height: number, radius: number, external: boolean) {
  // On tall, narrow idle settings, keep the flare inside the window.
  const inset = external ? 0 : width * 0.107;
  const depth = Math.min(height / 2, 28, external ? Infinity : inset / 0.84);
  const tall = Math.min(1, (height - depth * 2) / depth);
  const bend = depth * 0.08;
  const join = depth * (1 + tall);
  const r = Math.min(radius, height - join);
  const lower = r * (1.08 - 0.08 * tall);
  // Keep the puppy centered within the idle width. Panels and camera
  // cutouts need the entire content width, so their shoulders sit outside.
  const left = Math.min(1.24 * depth, inset);
  const right = width - left;
  const flare = 0.84 * depth;
  const neck = bend * tall;
  const lead = bend - neck;
  const handle = 0.15 * depth;
  const mid = (depth + join) / 2;
  // Matching commands allow continuous path interpolation on reversal.
  return [
    `M ${left - flare} 0`,
    `C ${left - handle} 0 ${left - neck - bend} ${depth / 2} ${left - neck} ${depth}`,
    `C ${left} ${mid} ${left} ${join} ${left} ${join}`,
    `V ${height - r}`,
    `C ${left + lead} ${height - r / 2} ${left + lower * 0.26} ${height} ${left + lower} ${height}`,
    `H ${right - lower}`,
    `C ${right - lower * 0.26} ${height} ${right - lead} ${height - r / 2} ${right} ${height - r}`,
    `V ${join}`,
    `C ${right} ${join} ${right} ${mid} ${right + neck} ${depth}`,
    `C ${right + neck + bend} ${depth / 2} ${right + handle} 0 ${right + flare} 0 Z`,
  ].join(" ");
}

export function outline(width: number, height: number, radius: number, external: boolean) {
  return `path("${contour(width, height, radius, external)}")`;
}

export function transition(s: Settings, reduced: boolean) {
  if (reduced) return { duration: 0 };
  // Keep the fastest setting long enough to show intermediate frames. Both
  // control points stay inside the unit square, even at maximum intensity.
  const duration = 0.28 + (180 - s.speed) * 0.002;
  return {
    duration,
    ease: `cubic-bezier(0.32, 0, ${0.56 - s.intensity * 0.002}, 1)`,
  };
}

type Size = { width: number; height: number; radius: number; external: boolean };
// Reserve the larger surface before opening and release it only after
// closing. An interrupted close can reuse the same host without resizing.
export function animationHost(previous: Size | null, target: Size, moving: boolean) {
  if (
    !moving ||
    !previous ||
    (previous.width <= target.width &&
      previous.height <= target.height &&
      previous.radius >= target.radius &&
      (!previous.external || target.external))
  )
    return target;
  return {
    width: Math.max(previous.width, target.width),
    height: Math.max(previous.height, target.height),
    radius: Math.min(previous.radius, target.radius),
    external: previous.external || target.external,
  };
}

// Query only the element's own transitions, once per change. Equal endpoints,
// reduced motion and first mounts can settle without waiting for an event.
// Cancellation (e.g. reducing motion mid-flight) must release the layer too.
export function afterMotion(element: HTMLElement | null, settle: () => void) {
  const animations = element?.getAnimations() ?? [];
  if (!animations.length) {
    settle();
    return;
  }
  let current = true;
  void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
    if (current) settle();
  });
  return () => {
    current = false;
  };
}
