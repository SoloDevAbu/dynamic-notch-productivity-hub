import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { engine } from "../engine/state";
import { preferencesWindow } from "../engine/bridge";
import { added, failure, openTools, type Added } from "../hub/api";
import defaults from "./defaults.json";
export type Options = typeof defaults;
export type Session = {
  id: string;
  source: string;
  title?: string;
  artist?: string;
  album?: string;
  art?: string;
  current?: boolean;
  playing: boolean;
  status?: string;
  controls: string[];
  volume?: number;
  shuffle?: boolean;
  repeat?: number;
  position?: number;
  duration?: number;
  rate?: number;
  stamp?: number;
};
type FileInfo = { name: string; size: number };
export type Snapshot = {
  prefs: Options;
  folders: string[];
  media: { sessions: Session[]; message?: string } | null;
  downloads: { active: (FileInfo & { id: string; rate?: number })[]; issue?: boolean } | null;
  history: (FileInfo & { id: string })[];
};
export type Request =
  | { op: "init" | "retry" | "clear" | "folder" }
  | { op: "remove"; index: number }
  | { op: "configure"; patch: Partial<Options> }
  | { op: "control"; id: string; action: string; value: number }
  | { op: "art"; key: string }
  | { op: "file"; id: string; action: string };
export const useLive = create<Snapshot & { selected: string; current?: Session }>(() => ({
  prefs: defaults,
  folders: [],
  media: null,
  downloads: null,
  history: [],
  selected: "",
}));
export function choose(sessions: Session[], id: string, preferred: string) {
  return (
    sessions.find((s) => s.id === id) ??
    sessions.find((s) => s.source === preferred) ??
    sessions.find((s) => s.current && s.playing) ??
    sessions.find((s) => s.playing) ??
    sessions.find((s) => s.current) ??
    sessions[0]
  );
}
export function position(s: Session, now: number) {
  return Math.max(
    0,
    Math.min(
      s.duration || Infinity,
      (s.position ?? 0) + (s.playing ? Math.max(0, now - (s.stamp ?? now)) * (s.rate ?? 1) : 0),
    ),
  );
}
function update(data: Snapshot, id = useLive.getState().selected) {
  const prev = useLive.getState(),
    p = data.prefs;
  const previous = prev.current;
  const sessions = data.media?.sessions ?? [];
  const selected = sessions.some((s) => s.id === id) ? id : "";
  const current = choose(sessions, selected, p.preferred);
  for (const s of sessions) s.stamp ??= Date.now();
  const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const prefs = same(p, prev.prefs) ? prev.prefs : p;
  useLive.setState({ ...data, prefs, selected, current });
  if (preferencesWindow) return;
  if (prefs !== prev.prefs) engine.preferences(prefs);
  const present = (id: string, title: string, persistent = true) =>
    engine.present({
      id,
      title,
      priority: persistent ? 2 : 4,
      persistent,
      progress: 0,
      expires: Date.now() + p.duration,
    });
  if (current) {
    const title = current.title || current.source;
    const changed =
      current.id !== previous?.id ||
      current.title !== previous?.title ||
      current.artist !== previous?.artist;

    if (current.playing) present("media", title);
    else engine.remove("media");
    if (p.changes && (changed || current.playing !== previous?.playing)) {
      const message =
        previous && current.id !== previous.id
          ? current.source
          : changed && current.playing
            ? "Now playing"
            : current.playing
              ? "Resumed"
              : current.status === "stopped"
                ? "Stopped"
                : "Paused";
      present("media-change", `${message} · ${title}`, false);
    } else if (!p.changes) engine.remove("media-change");
  } else {
    engine.remove("media");
    engine.remove("media-change");
  }
  const count = data.downloads?.active.length;
  if (count) present("downloads", count === 1 ? "1 download" : `${count} downloads`);
  else engine.remove("downloads");
  if (!p.downloads || !p.completed) engine.remove("downloaded");
}
export const select = (id: string) => update(useLive.getState(), id);
export async function call<T>(request: Request): Promise<T> {
  if (import.meta.env.MODE !== "desktop")
    return (await import("../preview/live")).simulate(request) as Promise<T>;
  return invoke<T>("live_action", { request });
}
export function send(request: Request) {
  return call<Added>(request)
    .then((result) => {
      if (request.op === "file" && result) {
        if (request.action === "tools" && result.ids?.length) openTools(result.ids);
        else added(result);
      }
    })
    .catch(failure);
}
export const configure = (patch: Partial<Options>) => send({ op: "configure", patch });
export const control = (s: Session, action: string, value = 0) =>
  send({ op: "control", id: s.id, action, value: Math.round(value) });
const cache = new Map<string, Promise<{ url: string; accent: string } | null>>();
export function artwork(key: string) {
  let picture = cache.get(key);
  if (!picture) {
    picture = call<{ url: string; accent: string } | null>({ op: "art", key }).catch(() => null);
    cache.set(key, picture);
    if (cache.size > 8) cache.delete([...cache.keys()][0]);
  }
  return picture;
}
export async function connectLive() {
  let initial = true;
  const pending: Partial<Snapshot> = {};
  const receive = (patch: Partial<Snapshot>) => {
    if (initial) {
      Object.assign(pending, patch);
      return;
    }
    const state = { ...useLive.getState(), ...patch };
    if (!state.prefs.art || !state.media?.sessions.length) cache.clear();
    const prev = useLive.getState();
    if (
      prev.media !== state.media &&
      prev.media &&
      state.media &&
      JSON.stringify(state.media) ===
        JSON.stringify(prev.media, (k, v) => (k === "stamp" ? undefined : v))
    )
      state.media = prev.media;
    update(state);
  };
  const stop =
    import.meta.env.MODE === "desktop"
      ? await listen<Snapshot>("live-state", (e) => receive(e.payload))
      : (await import("../preview/live")).connect(receive);
  try {
    const snapshot = await call<Snapshot>({ op: "init" });
    initial = false;
    receive({ ...snapshot, ...pending });
  } catch (e) {
    stop();
    throw e;
  }
  return () => {
    stop();
    cache.clear();
  };
}
