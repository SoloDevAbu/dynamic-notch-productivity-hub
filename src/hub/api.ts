import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { useEffect, useState } from "react";
import { engine, useHub } from "../engine/state";
import { focus, preferencesWindow, problem } from "../engine/bridge";
import defaults from "./defaults.json";
export type Preferences = typeof defaults;
export type Module = keyof Preferences;
export type Note = { id: string; title: string; body: string; markdown: boolean };
export type Item = Omit<Note, "body"> & {
  created: number;
  modified: number;
  pinned: boolean;
  size: number;
  kind: string;
  missing: boolean;
  managed: boolean;
};
export type Page = { total: number; items: Item[] };
export type Added = { added: number; failed: number; ids?: string[] };
export type Action =
  | { op: "backup"; restore: boolean }
  | { op: "preferences" | "clean" | "usage" }
  | { op: "configure"; module: Module; changes: object }
  | { op: "list"; module: Module; q: string; kind: string; offset: number }
  | { op: "copy" | "pin"; module: Module; id: string }
  | { op: "preview"; module: Module; id: string; large: boolean }
  | { op: "remove"; module: Module; id?: string; all: boolean }
  | { op: "file"; id: string; action: string }
  | { op: "pick"; folders: boolean }
  | { op: "note"; id: string }
  | ({ op: "save" } & Note)
  | { op: "export"; id?: string; markdown: boolean };
export async function request<T = void>(request: Action): Promise<T> {
  if (import.meta.env.MODE !== "desktop")
    return (await import("../preview/mock")).simulate(request) as Promise<T>;
  return invoke<T>("productivity", { request });
}
export const useData = create(() => ({
  prefs: defaults,
  revision: 0,
  dropped: [] as string[],
  onDrop: null as null | ((ids: string[]) => void),
  showJobs: false,
  toolRequest: [] as string[],
  clips: 0,
  createNote: false,
  ready: false,
}));
export const refresh = () => useData.setState((s) => ({ revision: s.revision + 1 }));
export function notify(title: string, error = false) {
  const widget = useHub.getState().widget;
  const group = error
    ? "error"
    : widget === "notes" || widget === "clipboard" || widget === "shelf"
      ? widget
      : "success";
  engine.present({
    id: `operation-${group}`,
    group,
    title,
    priority: 1,
    progress: 100,
    expires: Date.now() + 1900,
  });
}
export function failure(error: unknown) {
  if (preferencesWindow || document.querySelector("dialog[open]")) problem(error);
  else notify(typeof error === "string" ? error : "Operation failed", true);
}
export function quick() {
  engine.select("notes");
  if (useHub.getState().widget !== "notes") return;
  engine.send("expand");
  focus(true);
  useData.setState({ createNote: true });
}
export function openTools(ids: string[]) {
  useData.setState({ toolRequest: ids });
  engine.select("tools");
  if (useHub.getState().widget === "tools") engine.send("expand");
}
export function added(result: Added | null, drop = false) {
  const take = useData.getState().onDrop;
  if (drop && take && result?.ids?.length) {
    useData.setState({ onDrop: null });
    refresh();
    take(result.ids);
    return;
  }
  if (!result) return;
  refresh();
  if (result.ids?.length) {
    useData.setState({ dropped: result.ids });
    if (useHub.getState().widget === "tools") {
      openTools(result.ids);
      return;
    }
  }
  if (result.added) engine.select("shelf");
  notify(
    result.failed
      ? `${result.added} added · ${result.failed} skipped`
      : result.added
        ? result.added + (result.added === 1 ? " file added" : " files added")
        : "Already on shelf",
  );
}
let queue = Promise.resolve();
export function configure<M extends Module>(module: M, changes: Partial<Preferences[M]>) {
  queue = queue
    .then(async () => {
      const prefs = await request<Preferences>({ op: "configure", module, changes });
      useData.setState({ prefs });
      refresh();
    })
    .catch(failure);
  return queue;
}
let endDrag: (() => void) | undefined;
export function finishDrag() {
  endDrag?.();
  endDrag = undefined;
  engine.send("unlock");
}
export function startDrag(id: string, send?: () => Promise<void>) {
  finishDrag();
  const release = engine.hold();
  const timer = setTimeout(finishDrag, 30000);
  endDrag = () => {
    clearTimeout(timer);
    release();
  };
  (send ? send() : request({ op: "file", action: "drag", id })).catch((e) => {
    finishDrag();
    failure(e);
  });
}
export async function init() {
  const off: (() => void)[] = [];
  try {
    if (import.meta.env.MODE === "desktop") {
      off.push(
        await listen<Preferences>("hub-preferences", (e) => {
          useData.setState({ prefs: e.payload });
          refresh();
        }),
      );
      off.push(
        await listen<string>("hub-changed", (e) => {
          if (e.payload === "clipboard") useData.setState((s) => ({ clips: s.clips + 1 }));
          else refresh();
        }),
      );
      off.push(await listen<string>("hub-warning", (e) => failure(e.payload)));
      if (!preferencesWindow) {
        off.push(await listen<Added>("files-added", (e) => added(e.payload, true)));
        off.push(await listen("new-note", quick));
        off.push(
          await listen<boolean>("drag-finished", (e) => {
            finishDrag();
            if (!e.payload) notify("Drag failed");
          }),
        );
      }
    } else off.push((await import("../preview/mock")).connectMock());
    try {
      useData.setState({ prefs: await request<Preferences>({ op: "preferences" }), ready: true });
    } catch (e) {
      problem(e);
    }
    window.addEventListener("focus", refresh);
  } catch (error) {
    for (const cleanup of off) cleanup();
    throw error;
  }
  return () => {
    for (const cleanup of off) cleanup();
    window.removeEventListener("focus", refresh);
  };
}
export function usePage(module: Module, q: string, kind = "", enabled = true) {
  const revision = useData((s) =>
    enabled ? s.revision + (module === "clipboard" ? s.clips : 0) : 0,
  );
  const ready = useData((s) => enabled && s.ready);
  const [page, set] = useState<Page>({ items: [], total: 0 });
  const [offset, turn] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restart pagination on a filter change
  useEffect(() => turn(0), [q, kind]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: invalidate local results after a mutation
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const timer = setTimeout(
      () => {
        request<Page>({ op: "list", module, q, kind, offset })
          .then((result) => {
            if (!alive) return;
            if (offset && !result.items.length) turn(0);
            else set(result);
          })
          .catch((e) => {
            if (!alive) return;
            set({ items: [], total: 0 });
            failure(e);
          });
      },
      q ? 16 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [module, q, kind, offset, revision, ready]);
  return { ...page, turn, offset };
}
export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  return n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}
export function stamp(time: number) {
  const date = new Date(time);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
}
