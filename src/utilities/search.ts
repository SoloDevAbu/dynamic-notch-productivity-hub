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
    const options = { isCaseSensitive: true, threshold: 0.38, ignoreLocation: true };
    // A single Bitap pattern with k edits must preserve at least one of k+1
    // disjoint substrings. Keep original order and let Fuse rank every survivor.
    // Don't partition long patterns (Fuse can match any of several chunks).
    if (names.length >= 1000 && lower.length >= 2 && lower.length <= 32) {
      const parts = Math.floor(lower.length * options.threshold) + 1;
      const pieces = Array.from({ length: parts }, (_, i) =>
        lower.slice(
          Math.floor((i * lower.length) / parts),
          Math.floor(((i + 1) * lower.length) / parts),
        ),
      );
      const ids: number[] = [];
      for (let i = 0; i < names.length; i++) {
        for (const piece of pieces)
          if (names[i].includes(piece)) {
            ids.push(i);
            break;
          }
        if (ids.length > names.length / 4) break;
      }
      if (ids.length <= names.length / 4) {
        return new Fuse(
          ids.map((i) => names[i]),
          options,
        )
          .search(lower)
          .map((r) => items[ids[r.refIndex]]);
      }
    }
    fuse ??= new Fuse(names, options);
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
