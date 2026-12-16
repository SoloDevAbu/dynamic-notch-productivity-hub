import { request, refresh, notify, failure, type Note } from "./api";
const prefix = "notch-draft-";
export function recover(id?: string): Note | undefined {
  try {
    if (id === undefined) {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(prefix)) continue;
        const draft = recover(k.slice(prefix.length));
        if (draft) return draft;
      }
      return;
    }
    if (!id) return;
    const key = prefix + id;
    const n = JSON.parse(localStorage.getItem(key) || "null");
    if (
      n &&
      prefix + n.id === key &&
      typeof n.title === "string" &&
      typeof n.body === "string" &&
      typeof n.markdown === "boolean"
    )
      return { id: n.id, title: n.title, body: n.body, markdown: n.markdown };
  } catch {}
}
export function stage(note: Note) {
  try {
    localStorage.setItem(prefix + note.id, JSON.stringify(note));
  } catch {
    notify("Draft recovery unavailable");
  }
}
export function forget(id: string) {
  try {
    localStorage.removeItem(prefix + id);
  } catch {}
}
let queue = Promise.resolve();
export function commit(note: Note) {
  const task = queue.then(async () => {
    await request({ op: "save", ...note });
    const draft = recover(note.id);
    if (
      draft &&
      draft.title === note.title &&
      draft.body === note.body &&
      draft.markdown === note.markdown
    )
      forget(note.id);
    refresh();
  });
  queue = task.catch(failure);
  return task;
}
export function counts(text: string) {
  return {
    words: text.trim() ? text.trim().split(/\s+/u).length : 0,
    characters: Array.from(text).length,
  };
}
