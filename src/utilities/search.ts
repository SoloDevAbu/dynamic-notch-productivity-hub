import Fuse from "fuse.js";
import type { Entry } from "./api";
export function favorites(items: Entry[]) {
  return items
    .filter((i) => i.position !== null)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(a.position) - Number(b.position));
}
const indexes = new WeakMap<Entry[], { fuzzy: boolean; search: (text: string) => Entry[] }>();
export function createIndex(items: Entry[], fuzzy: boolean) {
  const cached = indexes.get(items);
  if (cached?.fuzzy === fuzzy) return cached.search;
  let fuse: Fuse<Entry> | undefined;
  const pinned = favorites(items);
  const recent = items
    .filter((i) => i.recent && i.position === null)
    .sort((a, b) => Number(b.recent) - Number(a.recent));
  const rest = items
    .filter((i) => i.position === null && !i.recent)
    .sort((a, b) => a.label.localeCompare(b.label));
  const all = [...pinned, ...recent, ...rest];
  const search = (text: string) => {
    const q = text.trim();
    if (!q) return all;
    if (fuzzy) fuse ??= new Fuse(items, { keys: ["label"], threshold: 0.38, ignoreLocation: true });
    if (fuse) return fuse.search(q).map((r) => r.item);
    const lower = q.toLowerCase();
    return items.filter((i) => i.label.toLowerCase().includes(lower));
  };
  indexes.set(items, { fuzzy, search });
  return search;
}
export function shortcut(value: string) {
  return value === "Off"
    ? ""
    : value.replace("CommandOrControl", navigator.platform.includes("Mac") ? "⌘" : "Ctrl");
}
