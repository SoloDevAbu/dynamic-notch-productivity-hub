import { invoke } from "@tauri-apps/api/core";
import { listen, TauriEvent } from "@tauri-apps/api/event";
import { engine, useHub, type Environment } from "./state";
import { validate, type Settings } from "../settings/model";
import type { Activity } from "./activities";

export const native = import.meta.env.MODE === "desktop";
export const preferencesWindow = native && location.search.includes("settings");
type Snapshot = { settings: Settings; environment: Environment };
type Bounds = { width: number; height: number; radius: number; visible: boolean };
interface Commands {
  bootstrap: [undefined, Snapshot];
  resize: [Bounds, undefined];
  open_settings: [undefined, undefined];
  interactive: [{ active: boolean }, undefined];
  update: [{ changes: Partial<Settings> }, Settings];
}
function call<K extends keyof Commands>(key: K, args: Commands[K][0]) {
  return invoke<Commands[K][1]>(key, args);
}
export function problem(error: unknown) {
  useHub.setState({ error: String(error) });
}

export async function connect() {
  const subscriptions: Array<() => void> = [];
  function receive({ settings, environment }: Snapshot, start = false) {
    engine.configure(validate({ ...settings, ...pending }), start);
    engine.environment(environment);
  }
  try {
    subscriptions.push(await listen<Snapshot>("preferences", (e) => receive(e.payload)));
    subscriptions.push(await listen<string>("problem", (e) => problem(e.payload)));
    if (!preferencesWindow) {
      subscriptions.push(
        await listen<"toggle" | "expand" | "outside" | "hide" | "show">("action", (e) => {
          engine.send(e.payload);
          if (
            (e.payload === "toggle" || e.payload === "expand") &&
            useHub.getState().mode === "expanded"
          )
            focus(true);
        }),
      );
      subscriptions.push(
        await listen<Activity & { duration: number }>("activity", (e) =>
          engine.present({ ...e.payload, expires: Date.now() + e.payload.duration }),
        ),
      );
      for (const type of [TauriEvent.DRAG_ENTER, TauriEvent.DRAG_LEAVE, TauriEvent.DRAG_DROP]) {
        subscriptions.push(
          await listen(type, () =>
            engine.send(type === TauriEvent.DRAG_ENTER ? "drop" : "endDrop"),
          ),
        );
      }
    }
    receive(await call("bootstrap", undefined), true);
    return () =>
      subscriptions.forEach((off) => {
        off();
      });
  } catch (error) {
    for (const off of subscriptions) off();
    throw error;
  }
}

let previewOpen = () => {};
export function setPreviewHandler(handler: () => void) {
  previewOpen = handler;
}
export function openSettings() {
  if (native) void call("open_settings", undefined).catch(problem);
  else previewOpen();
}
export function focus(active: boolean) {
  if (native) void call("interactive", { active }).catch(problem);
}

let saving = false;
let pending: Partial<Settings> = {};
async function flush() {
  if (saving) return;
  saving = true;
  try {
    while (Object.keys(pending).length) {
      const changes = pending;
      pending = {};
      try {
        await call("update", { changes });
      } catch (error) {
        problem(error);
        engine.configure((await call("bootstrap", undefined)).settings);
      }
    }
  } catch (error) {
    problem(error);
  } finally {
    saving = false;
  }
}
// Await persistence for multi-section changes so service updates can roll back on error.
export async function commit(changes: Partial<Settings>) {
  if (saving) throw Error("Settings are still saving. Try again.");
  if (native) {
    const settings = await call("update", { changes });
    engine.configure(validate(settings));
  } else {
    const settings = validate({ ...useHub.getState().settings, ...changes });
    localStorage.setItem("notch-preview", JSON.stringify(settings));
    engine.configure(settings);
  }
}
export function change(changes: Partial<Settings>) {
  const old = useHub.getState().settings;
  const settings = validate({ ...old, ...changes });
  engine.configure(settings);
  useHub.setState({ error: "" });
  if (native) {
    Object.assign(pending, changes);
    if (old.defaultWidget !== settings.defaultWidget)
      pending.defaultWidget = settings.defaultWidget;
    void flush();
  } else {
    try {
      localStorage.setItem("notch-preview", JSON.stringify(settings));
    } catch (error) {
      problem(error);
    }
  }
}

// Only the newest animation frame matters while a native move is outstanding.
let moving = false;
let placed = "";
let lastDisplay: Environment | undefined;
let next: Bounds | undefined;
export async function syncFrame(bounds: Bounds) {
  if (!native) return;
  next = bounds;
  if (moving) return;
  moving = true;
  try {
    while (next) {
      const frame = next;
      next = undefined;
      const { settings, environment } = useHub.getState();
      const scale = environment?.selected.scale ?? 1;
      const key = [
        frame.visible,
        settings.offsetX,
        settings.offsetY,
        ...[frame.width, frame.height, frame.radius].map((n) => Math.round(n * scale)),
      ].join("/");
      if (lastDisplay === environment && placed === key) continue;
      await call("resize", frame);
      lastDisplay = environment;
      placed = key;
    }
  } catch (error) {
    problem(error);
  } finally {
    moving = false;
  }
}
