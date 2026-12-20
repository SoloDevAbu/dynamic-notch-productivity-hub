import type defaults from "../live/defaults.json";
export type Group = keyof typeof defaults.priority;
export interface Activity {
  id: string;
  title: string;
  priority: number;
  progress: number;
  expires: number;
  persistent?: boolean;
  group?: Group;
}
export function category(id: string): Group | undefined {
  if (id.startsWith("event-")) return "calendar";
  if (id.startsWith("task-")) return "tasks";
  if (id.startsWith("quick-")) return "actions";
  if (id.startsWith("power-") || ["charging", "battery"].includes(id)) return "battery";
  if (id.startsWith("files-")) return "processing";
  if (id.startsWith("media")) return id === "media-error" ? "error" : "media";
  if (id.startsWith("download")) return "downloads";
  if (id.startsWith("timer")) return "focus";
  if (["cpu", "memory", "disk"].includes(id)) return "system";
}
export function ranked(queue: Activity[], p: typeof defaults, quiet: boolean) {
  // Preserve original priority for basic system alerts until explicitly customized.
  const rank = (a: Activity) =>
    a.group
      ? (a.id === "charging" || a.id === "battery"
          ? a.priority + p.priority.battery - 4
          : p.priority[a.group]) *
          10 +
        (a.persistent ? 0 : 10) +
        a.priority
      : a.priority * 10 + 10 + a.priority;
  // A transient track announcement temporarily represents its player.
  const announce = !quiet && queue.some((a) => a.id === "media-change");
  return queue
    .filter((a) => !announce || a.id !== "media")
    .filter((a) => (!a.group || p.priority[a.group] > 0) && (!quiet || a.persistent))
    .sort((a, b) => rank(b) - rank(a));
}
export function current(queue: Activity[], now: number) {
  return queue.filter((a) => a.expires > now).sort((a, b) => b.priority - a.priority)[0];
}
export function register(queue: Activity[], item: Activity, now = Date.now()) {
  const rest = queue.filter((a) => a.id !== item.id && a.expires > now);
  if (rest.length >= 32) {
    let index = rest.length - 1;
    while (index >= 0 && rest[index].persistent) index--;
    rest.splice(index < 0 ? rest.length - 1 : index, 1);
  }
  return [item, ...rest];
}
