import { extensions } from "../studio/packages";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { engine, useHub } from "../engine/state";
import { focus, preferencesWindow } from "../engine/bridge";
import { failure } from "../hub/api";
import defaults from "./defaults.json";
import chime from "./chime.wav";
export type Options = Omit<typeof defaults, "system"> & {
  system: Omit<typeof defaults.system, "alerts"> & { alerts: string[] };
};
export type Mode = "pomodoro" | "countdown" | "stopwatch";
export type Timer = {
  mode: Mode;
  phase: "focus" | "short" | "long";
  round: number;
  status: "idle" | "paused" | "running" | "finished";
  elapsed: number;
  duration: number;
  laps: number[];
  saved: number;
};
export type Entry = {
  id: string;
  label: string;
  kind: string;
  position: number | null;
  custom: boolean;
  pinned: boolean;
  recent: number | null;
  available: boolean;
};
export type Stats = { day: number; week: number; count: number };
export type Metric = {
  time: number;
  os?: string;
  uptime?: number;
  cpu?: {
    load: number | null;
    model: string;
    physical: number | null;
    logical: number;
    cores: number[] | null;
  };
  memory?: { total: number; available: number; used: number; load: number };
  disk?: { mount: string; total: number; used: number; free: number; load: number }[];
  network?: { interfaces: string[]; rate: number[] | null; total: number[] };
  battery?: {
    charge: number;
    state: string;
    power: string;
    health: number | null;
    remaining: number | null;
    cycles: number | null;
  };
  temperature?: number;
  gpu?: number;
};
export type TimerCommand = {
  op: "timer";
  action: "toggle" | "reset" | "select" | "skip" | "lap" | "cancel" | "start" | "pause" | "resume";
  mode?: Mode;
  seconds?: number;
};
export type Launch = {
  op: "launch";
  action:
    | "refresh"
    | "icon"
    | "favorite"
    | "unfavorite"
    | "pin"
    | "up"
    | "down"
    | "remove"
    | "open"
    | "forget"
    | "web"
    | "file"
    | "folder"
    | "app";
  id?: string;
  name?: string;
  address?: string;
};
export type Command =
  | TimerCommand
  | Launch
  | { op: "observe"; view: "expanded" | "compact" | "hidden" | "disabled"; timerVisible: boolean }
  | { op: "settings"; section: keyof Options; patch: object }
  | { op: "init" | "catalog" | "stats" | "clearHistory" };
export const initial: Timer = {
  status: "idle",
  mode: "pomodoro",
  phase: "focus",
  round: 1,
  elapsed: 0,
  duration: 1500000,
  laps: [],
  saved: 0,
};
export const useUtils = create(() => ({
  prefs: defaults as Options,
  timer: initial,
  catalog: [] as Entry[],
  history: [] as Metric[],
  stats: { day: 0, week: 0, count: 0 },
  ready: false,
}));
export async function utility<T = void>(request: Command): Promise<T> {
  if (import.meta.env.MODE !== "desktop")
    return (await import("../preview/utilities")).simulate(request) as Promise<T>;
  return invoke<T>("utility", { request });
}
// One in-flight read per WebView. Changes during a read request at most one follow-up.
let readers = 0,
  dirty = true;
let loading: Promise<void> | undefined;
let eviction: ReturnType<typeof setTimeout>;
async function readCatalog() {
  while (readers && dirty) {
    dirty = false;
    const items = await utility<Entry[]>({ op: "catalog" });
    if (readers && !dirty) useUtils.setState({ catalog: items });
    if (!readers) dirty = true;
  }
}
export function catalog() {
  dirty = true;
  loading ??= readCatalog()
    .catch((error) => {
      dirty = true;
      throw error;
    })
    .finally(() => {
      loading = undefined;
    });
  return loading;
}
export function subscribeCatalog() {
  clearTimeout(eviction);
  readers++;
  if (dirty && !loading) void catalog().catch(failure);
  return () => {
    if (!--readers)
      eviction = setTimeout(() => {
        dirty = true;
        useUtils.setState({ catalog: [] });
      }, 30000);
  };
}
export async function stats() {
  useUtils.setState({ stats: await utility<Stats>({ op: "stats" }) });
}
export function active(t: Timer) {
  return t.status === "running" || t.status === "paused";
}
export function clock(ms: number, round = false) {
  const seconds = (round ? Math.ceil : Math.floor)(Math.max(ms, 0) / 1000);
  return [
    ...(seconds >= 3600 ? [Math.floor(seconds / 3600)] : []),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
export function duration(t: Timer, p: Options["focus"]) {
  return t.mode === "pomodoro" && t.status === "idle"
    ? 60000 * (t.phase === "focus" ? p.minutes : t.phase === "short" ? p.short : p.long)
    : t.duration;
}
export function display(t: Timer, p: Options["focus"]) {
  return t.mode === "stopwatch" ? clock(t.elapsed) : clock(duration(t, p) - t.elapsed, true);
}
export function timerState(timer: Timer) {
  const old = useUtils.getState().timer;
  if (
    old.saved === timer.saved &&
    old.elapsed === timer.elapsed &&
    old.status === timer.status &&
    old.mode === timer.mode &&
    old.laps.length === timer.laps.length &&
    old.phase === timer.phase &&
    old.duration === timer.duration &&
    old.round === timer.round
  )
    return;
  useUtils.setState({ timer });
  if (old.phase !== timer.phase || (timer.status === "finished" && old.status !== "finished"))
    void stats().catch(failure);
}
export function timerAction(action: TimerCommand["action"], mode?: Mode, seconds?: number) {
  return utility<Timer>({ op: "timer", action, mode, seconds }).then(timerState).catch(failure);
}
export function append(history: Metric[], data: Metric, seconds: number) {
  return [
    ...history.filter((d) => d.time >= data.time - seconds * 1000 && d.time < data.time),
    data,
  ].slice(-300);
}
export function accept(data: Metric) {
  useUtils.setState((s) => ({ history: append(s.history, data, s.prefs.system.history) }));
}
export function showLauncher() {
  engine.select("launcher");
  if (useHub.getState().widget === "launcher") {
    engine.send("expand");
    focus(true);
    document.querySelector<HTMLInputElement>(".launcher input")?.select();
  }
}
function applyPrefs(prefs: Options) {
  useUtils.setState((s) => ({
    prefs,
    history:
      JSON.stringify(s.prefs.system.metrics) === JSON.stringify(prefs.system.metrics)
        ? s.history
        : [],
  }));
}
let queue = Promise.resolve();
export function configure<K extends keyof Options>(section: K, patch: Partial<Options[K]>) {
  queue = queue
    .then(async () => {
      const prefs = await utility<Options>({ op: "settings", section, patch });
      applyPrefs(prefs);
      if (section === "launcher" && import.meta.env.MODE !== "desktop") await catalog();
    })
    .catch(failure);
  return queue;
}
export function play() {
  void new Audio(chime).play().catch(() => failure("Sound unavailable"));
}
export async function connectUtilities() {
  const off: (() => void)[] = [];
  try {
    if (import.meta.env.MODE === "desktop") {
      off.push(await listen<Options>("utility-settings", (e) => applyPrefs(e.payload)));
      off.push(await listen("catalog-changed", () => void catalog().catch(failure)));
      off.push(await listen("history-changed", () => void stats().catch(failure)));
      if (!preferencesWindow) {
        off.push(await listen<Timer>("timer-state", (e) => timerState(e.payload)));
        off.push(await listen<Metric>("metrics", (e) => accept(e.payload)));
        off.push(await listen("open-launcher", showLauncher));
        off.push(await listen("chime", play));
      }
    } else off.push((await import("../preview/utilities")).connect());
    const state = await utility<{ prefs: Options; timer: Timer }>({ op: "init" });
    useUtils.setState({ ...state, ready: true });

    if (!preferencesWindow) {
      let previous: string | undefined;
      let pending: Extract<Command, { op: "observe" }> | undefined;
      let observing = false;
      // Serialize view changes so out-of-order workers cannot restart a hidden sampler.
      async function flushView() {
        if (observing) return;
        observing = true;
        try {
          while (pending) {
            const next = pending;
            pending = undefined;
            await utility(next).catch(failure);
          }
        } finally {
          observing = false;
        }
      }
      function synchronize() {
        const { timer, prefs } = useUtils.getState();
        const { widget, settings } = useHub.getState();
        const persist =
          prefs.focus.compact &&
          active(timer) &&
          !settings.disabled.includes("focus") &&
          !settings.hidden.includes("focus");
        if (persist)
          engine.present({
            id: "timer",
            priority: 1,
            progress: 0,
            title: "Focus Timer",
            persistent: true,
            expires: Infinity,
          });
        else engine.remove("timer");
        engine.ongoing(widget === "system" && prefs.system.compact.length > 0);
        const { mode } = useHub.getState();
        const view = settings.disabled.includes("system")
          ? "disabled"
          : !settings.enabled ||
              (widget !== "system" && extensions(settings.studio).get(widget)?.kind !== "system")
            ? "hidden"
            : mode === "expanded"
              ? "expanded"
              : mode === "compact" && !persist && prefs.system.compact.length
                ? "compact"
                : "hidden";
        const timerVisible =
          (mode === "expanded" && widget === "focus") ||
          (mode === "compact" && persist && useHub.getState().activity?.id === "timer");
        const key = view + timerVisible;
        if (previous !== key) {
          previous = key;
          pending = { op: "observe", view, timerVisible };
          void flushView();
        }
      }
      // Progress, samples, icon results and elapsed-only ticks cannot change visibility.
      off.push(
        useHub.subscribe((s, prior) => {
          if (
            s.mode !== prior.mode ||
            s.widget !== prior.widget ||
            s.settings !== prior.settings ||
            s.activity?.id !== prior.activity?.id
          )
            synchronize();
        }),
        useUtils.subscribe((s, prior) => {
          if (s.prefs !== prior.prefs || active(s.timer) !== active(prior.timer)) synchronize();
        }),
      );
      synchronize();
    }
  } catch (error) {
    for (const cleanup of off) cleanup();
    throw error;
  }
  return () => {
    for (const remove of off) remove();
  };
}
