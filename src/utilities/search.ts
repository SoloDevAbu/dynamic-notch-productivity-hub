import Fuse from "fuse.js";
import type { Entry } from "./api";
export function favorites(items: Entry[]) {
  return items
    .filter((i) => i.position !== null)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(a.position) - Number(b.position));
}
export function createIndex(items: Entry[], fuzzy: boolean) {
  const fuse = fuzzy
    ? new Fuse(items, { keys: ["label"], threshold: 0.38, ignoreLocation: true })
    : null;
  const pinned = favorites(items);
  const recent = items
    .filter((i) => i.recent && i.position === null)
    .sort((a, b) => Number(b.recent) - Number(a.recent));
  const rest = items
    .filter((i) => i.position === null && !i.recent)
    .sort((a, b) => a.label.localeCompare(b.label));
  return (text: string) => {
    const q = text.trim();
    if (!q) return [...pinned, ...recent, ...rest];
    if (fuse) return fuse.search(q).map((r) => r.item);
    return items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
  };
}
export function shortcut(value: string) {
  return value === "Off"
    ? ""
    : value.replace("CommandOrControl", navigator.platform.includes("Mac") ? "⌘" : "Ctrl");
}
