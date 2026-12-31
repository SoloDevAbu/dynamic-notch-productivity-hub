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
export function transition(s: Settings, reduced: boolean) {
  if (reduced) return { duration: 0 };
  // Keep the fastest setting long enough to show intermediate frames. Both
  // control points stay inside the unit square, even at maximum intensity.
  const duration = 0.28 + (180 - s.speed) * 0.002;
  return {
    type: "tween" as const,
    duration,
    ease: [0.34, 0, 0.48 - s.intensity * 0.0026, 1] as const,
  };
}

type Size = { width: number; height: number; radius: number };
// Reserve the larger surface before opening and release it only after
// closing. An interrupted close can reuse the same host without resizing.
export function animationHost(previous: Size | null, target: Size, moving: boolean) {
  if (!moving || !previous) return target;
  return {
    width: Math.max(previous.width, target.width),
    height: Math.max(previous.height, target.height),
    radius: Math.min(previous.radius, target.radius),
  };
}
