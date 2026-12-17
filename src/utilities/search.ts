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
  let labels: string[] | undefined;
  let fuse: Fuse<string> | undefined;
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
    // There is only one searchable field. Fold it once per catalog, and keep
    // original IDs and duplicate names via Fuse's source position.
    const lower = q.toLowerCase();
    const names = labels ?? items.map((i) => i.label.toLowerCase());
    labels = names;
    if (!fuzzy) return items.filter((_, i) => names[i].includes(lower));
    fuse ??= new Fuse(names, { isCaseSensitive: true, threshold: 0.38, ignoreLocation: true });
    return fuse.search(lower).map((r) => items[r.refIndex]);
  };
  indexes.set(items, { fuzzy, search });
  return search;
}
export function shortcut(value: string) {
  return value === "Off"
    ? ""
    : value.replace("CommandOrControl", navigator.platform.includes("Mac") ? "⌘" : "Ctrl");
}
