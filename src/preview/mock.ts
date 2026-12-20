// Compiled exclusively for browser development and Playwright.
import {
  type Action,
  type Item,
  type Preferences,
  added,
  quick,
  refresh,
  failure,
  finishDrag,
} from "../hub/api";
import defaults from "../hub/defaults.json";
import alpine from "./alpine.webp";
type Row = Item & { body: string; image?: string };
function row(title: string, kind: string, size = 0, body = ""): Row {
  return {
    id: crypto.randomUUID(),
    title,
    kind,
    size,
    body,
    created: Date.now(),
    modified: Date.now(),
    pinned: false,
    missing: false,
    managed: false,
    markdown: true,
  };
}
type Demo = { prefs: Preferences; notes: Row[]; shelf: Row[]; clipboard: Row[] };
const key = "productivity-preview-v1";
const sample: Demo = {
  prefs: structuredClone(defaults),
  notes: [
    {
      ...row(
        "Design ideas",
        "note",
        0,
        "# Field notes\n\n- Save a few alpine photos\n- Review the **project brief**",
      ),
      pinned: true,
    },
  ],
  shelf: [
    { ...row("Project brief.pdf", "pdf", 2516582), pinned: true },
    { ...row("Alpine.jpg", "jpg", 5033165), image: alpine },
    row("Assets.zip", "zip", 19503513),
  ],
  clipboard: [],
};
const data: Demo = JSON.parse(localStorage.getItem(key) || "null") ?? sample;
export function prune(items: Row[], days: number, limit: number) {
  let n = 0;
  return items
    .sort((a, b) => b.created - a.created)
    .filter(
      (i) => i.pinned || ((!days || i.created > Date.now() - days * 86400000) && ++n <= limit),
    );
}
function persist() {
  for (const m of ["shelf", "clipboard"] as const) {
    const { days, limit } = data.prefs[m];
    data[m] = prune(data[m], days, limit);
  }
  localStorage.setItem(key, JSON.stringify(data));
}
export const mockShelf = () => data.shelf;
export async function drop(files: File[]) {
  let count = 0;
  for (const file of files) {
    if (data.shelf.some((i) => i.title === file.name && i.size === file.size)) continue;
    const item = row(file.name, file.name.split(".").pop()?.toLowerCase() || "file", file.size);
    if (file.type.startsWith("image/") && file.size < 512000)
      item.image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    item.managed = data.prefs.shelf.managed;
    data.shelf.unshift(item);
    count++;
  }
  persist();
  if (files.length)
    added(
      {
        added: count,
        failed: 0,
        ids: [
          ...new Set(
            files.flatMap((f) =>
              data.shelf.filter((i) => i.title === f.name && i.size === f.size).map((i) => i.id),
            ),
          ),
        ],
      },
      true,
    );
}
export function connectMock() {
  function keys(e: KeyboardEvent) {
    const shortcut = data.prefs.notes.shortcut;
    if (shortcut === "Off" || document.querySelector("dialog[open]")) return;
    if (
      e.code === `Key${shortcut.slice(-1)}` &&
      shortcut.includes("Alt") === e.altKey &&
      shortcut.includes("Shift") === e.shiftKey &&
      shortcut.includes("Command") === Boolean(e.ctrlKey || e.metaKey)
    ) {
      e.preventDefault();
      quick();
    }
  }
  function paste(e: ClipboardEvent) {
    const p = data.prefs.clipboard;
    if (
      !p.enabled ||
      p.paused ||
      !document.querySelector(".history") ||
      e.target instanceof HTMLInputElement
    )
      return;
    const body = e.clipboardData?.getData("text/plain") ?? "";
    const kind = /^https?:/.test(body)
      ? "url"
      : /=>|const |function |def /.test(body)
        ? "code"
        : "text";
    if (
      !body ||
      !p.types.includes(kind) ||
      body.length > p.mb * 1048576 ||
      (p.sensitive && /password|token|secret|^\d{4,19}$/i.test(body))
    )
      return;
    data.clipboard = data.clipboard.filter((i) => i.body !== body);
    data.clipboard.unshift(row(body, kind, body.length, body));
    persist();
    refresh();
  }
  window.addEventListener("paste", paste);
  window.addEventListener("keydown", keys);
  return () => {
    window.removeEventListener("paste", paste);
    window.removeEventListener("keydown", keys);
  };
}
function download(name: string, body: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export async function simulate(a: Action) {
  switch (a.op) {
    case "preferences":
      persist();
      return structuredClone(data.prefs);
    case "configure":
      Object.assign(data.prefs[a.module], a.changes);
      persist();
      return structuredClone(data.prefs);
    case "usage":
      return {
        shelf: data.shelf.filter((i) => i.managed).reduce((n, i) => n + i.size, 0),
        clipboard: data.clipboard.reduce((n, i) => n + i.size, 0),
        notes: data.notes.reduce((n, i) => n + i.body.length, 0),
        database: 0,
      };
    case "list": {
      const sort = a.module === "clipboard" ? "created" : data.prefs[a.module].sort;
      const items = data[a.module].filter(
        (i) =>
          `${i.title} ${i.body}`.toLowerCase().includes(a.q.toLowerCase()) &&
          (!a.kind || i.kind === a.kind),
      );
      items.sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          (sort === "title"
            ? a.title.localeCompare(b.title)
            : sort === "size"
              ? b.size - a.size
              : sort === "modified"
                ? b.modified - a.modified
                : b.created - a.created),
      );
      return { total: items.length, items: structuredClone(items.slice(a.offset, a.offset + 40)) };
    }
    case "clean":
      break;
    case "pin": {
      const item = data[a.module].find((i) => i.id === a.id);
      if (item) item.pinned = !item.pinned;
      break;
    }
    case "remove":
      data[a.module] = data[a.module].filter((i) => (a.id ? i.id !== a.id : !a.all && i.pinned));
      break;
    case "preview": {
      const item = data[a.module].find((i) => i.id === a.id);
      return item?.image || item?.body;
    }
    case "note": {
      const item = data.notes.find((i) => i.id === a.id);
      if (!item) throw Error();
      return { id: item.id, title: item.title, body: item.body, markdown: item.markdown };
    }
    case "save": {
      let item = data.notes.find((i) => i.id === a.id);
      if (!item) {
        item = row(a.title, "note");
        data.notes.unshift(item);
      }
      Object.assign(item, {
        id: a.id,
        body: a.body,
        markdown: a.markdown,
        modified: Date.now(),
        title: a.title,
      });
      break;
    }
    case "export": {
      const selected = data.notes.find((i) => i.id === a.id);
      download(
        `Notes.${a.markdown ? "md" : "txt"}`,
        selected?.body ?? data.notes.map((i) => `${i.title}\n${i.body}`).join("\n\n"),
      );
      return true;
    }
    case "copy": {
      const item = data[a.module].find((i) => i.id === a.id);
      if (item) await navigator.clipboard.writeText(item.body || item.title);
      return;
    }
    case "pick": {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.webkitdirectory = a.folders;
      input.onchange = () => void drop(Array.from(input.files ?? [])).catch(failure);
      input.click();
      return null;
    }
    case "file":
      finishDrag();
      throw "Available in the desktop app";
  }
  persist();
}
