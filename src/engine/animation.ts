import type { Settings } from "../settings/model";
import type { Display, Mode } from "./state";
export function dimensions(mode: Mode, s: Settings, d: Display | undefined, viewport: number) {
  const inset = d?.inset ?? 0;
  const idle = Math.max(s.width, (d?.cutout ?? 0) + 12);
  const wide = mode === "expanded" || mode === "drop";
  const compact = mode === "compact" || mode === "activity";
  const width = wide
    ? s.panelWidth
    : compact
      ? Math.max(idle, 288)
      : idle + (mode === "hovered" ? 18 : 0);
  const height = wide
    ? s.panelHeight + inset
    : compact
      ? 54 + inset
      : Math.max(s.height, inset) + (mode === "hovered" ? 5 : 0);
  return {
    width: Math.min(width, viewport, d?.width ?? Infinity),
    height: Math.min(height, d?.height ?? Infinity),
    borderBottomLeftRadius: Math.min(s.radius, height / 2),
    borderBottomRightRadius: Math.min(s.radius, height / 2),
  };
}
export function transition(s: Settings, reduced: boolean) {
  if (reduced) return { duration: 0 };
  const speed = s.speed / 100;
  return {
    type: "spring" as const,
    stiffness: 440 * speed * speed,
    damping: (43 - s.intensity * 0.12) * speed,
    mass: 1,
  };
}
