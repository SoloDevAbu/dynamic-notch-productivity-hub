import {
  initial,
  active,
  accept,
  play,
  showLauncher,
  timerAction,
  timerState,
  type Timer,
  type Command,
  type Entry,
  type Options,
  type Metric,
} from "../utilities/api";
import defaults from "../utilities/defaults.json";
import { engine } from "../engine/state";
import { notify } from "../hub/api";

function example(label: string, i: number): Entry {
  return {
    id: crypto.randomUUID(),
    label,
    kind: "app",
    custom: false,
    available: label !== "Archive Utility",
    pinned: i === 0,
    position: i < 2 ? i : null,
    recent: i === 2 ? Date.now() : null,
  };
}
const key = "preview-utilities";
const data: {
  timer: Timer;
  prefs: Options;
  items: Entry[];
  sessions: { at: number; ms: number }[];
} = JSON.parse(localStorage.getItem(key) || "null") ?? {
  timer: { ...initial },
  prefs: structuredClone(defaults),
  items: [
    "Calculator",
    "Text Editor",
    "Terminal",
    "Maps",
    "Calendar",
    "Camera",
    "Settings",
    "Archive Utility",
  ].map(example),
  sessions: [],
};
const save = () => localStorage.setItem(key, JSON.stringify(data));
let tick: ReturnType<typeof setTimeout> | undefined,
  sampling: ReturnType<typeof setTimeout> | undefined;
let visible = false,
  index = 0;
function update() {
  clearTimeout(tick);
  const t = data.timer,
    p = data.prefs.focus,
    now = Date.now();
  if (t.status === "running") {
    t.elapsed += Math.max(0, now - t.saved);
    t.saved = now;
    let left = p.rounds * 2;
    while (t.duration && t.elapsed >= t.duration && t.status === "running") {
      t.elapsed -= t.duration;
      let title = "Countdown finished";
      if (t.mode === "countdown") {
        t.status = "finished";
        t.elapsed = t.duration;
      } else {
        const focus = t.phase === "focus";
        title = focus ? "Focus complete" : "Break complete";
        if (focus) {
          data.sessions.push({ at: now - t.elapsed, ms: t.duration });
          t.phase = t.round >= p.rounds ? "long" : "short";
        } else {
          t.round = t.phase === "long" ? 1 : t.round + 1;
          t.phase = "focus";
        }
        t.duration = (t.phase === "focus" ? p.minutes : p[t.phase]) * 60000;
        if (!(focus ? p.autoBreak : p.autoFocus) || !--left) {
          t.status = "idle";
          t.elapsed = 0;
        }
      }
      engine.present({
        id: "timer-complete",
        title,
        priority: 5,
        progress: 100,
        expires: Date.now() + 4500,
      });
      if (p.sound) play();
      save();
    }
    timerState(structuredClone(t));
    if (t.status === "running") tick = setTimeout(update, 250);
  }
}
function sample() {
  clearTimeout(sampling);
  const m = data.prefs.system;
  if (!m.metrics.length || (!visible && !m.background)) return;
  index++;
  const cpu = Math.round(29 + 13 * Math.sin(index * 0.9));
  const item: Metric = {
    time: Date.now(),
    os: "Browser simulation",
    uptime: 19620,
    cpu: {
      load: cpu,
      physical: 4,
      logical: 8,
      model: "Simulated processor",
      cores: [21, 31, 34, 43, 22, 23, 46, 12],
    },
    memory: { total: 16e9, used: 9.6e9, available: 6.4e9, load: 60 },
    disk: [{ mount: "Preview", total: 512e9, free: 205e9, used: 307e9, load: 60 }],
    battery: {
      charge: 78,
      state: "charging",
      power: "External",
      cycles: 128,
      health: 96,
      remaining: null,
    },
    network: { rate: [1200000 + index * 100, 320000], total: [3e7, 2e7], interfaces: ["Preview"] },
  };
  for (const key of ["cpu", "memory", "battery", "network", "disk"] as const)
    if (!m.metrics.includes(key)) delete item[key];
  accept(item);
  sampling = setTimeout(sample, (visible ? m.interval : 30) * 1000);
}
export function connect() {
  update();
  function keys(e: KeyboardEvent) {
    if (document.querySelector("dialog[open]") || e.repeat) return;
    for (const key of ["launcher", "focus"] as const) {
      const s = data.prefs[key].shortcut;
      const k = s.split("+").at(-1);
      if (
        s !== "Off" &&
        e.code === (k === "Space" ? k : `Key${k}`) &&
        s.includes("Alt") === e.altKey &&
        s.includes("Shift") === e.shiftKey &&
        s.includes("Command") === !!(e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault();
        if (key === "launcher") showLauncher();
        else void timerAction("toggle");
      }
    }
  }
  window.addEventListener("keydown", keys);
  return () => {
    clearTimeout(tick);
    clearTimeout(sampling);
    window.removeEventListener("keydown", keys);
  };
}
function trim() {
  const sorted = data.items
    .filter((e) => e.recent)
    .sort((a, b) => (b.recent ?? 0) - (a.recent ?? 0));
  for (const e of sorted.slice(data.prefs.launcher.recent)) e.recent = null;
}
export async function simulate(c: Command) {
  switch (c.op) {
    case "init":
      return structuredClone({ timer: data.timer, prefs: data.prefs });
    case "settings":
      Object.assign(data.prefs[c.section], c.patch);
      trim();
      save();
      if (c.section === "system") sample();
      return structuredClone(data.prefs);
    case "stats": {
      const sum = (ms: number) =>
        data.sessions.filter((s) => s.at >= ms).reduce((n, s) => n + s.ms, 0);
      const day = new Date().setHours(0, 0, 0, 0);
      return {
        day: sum(day),
        week: sum(day - 6 * 86400000),
        count: data.sessions.filter((s) => s.at >= day - 6 * 86400000).length,
      };
    }
    case "clearHistory":
      data.sessions = [];
      save();
      return;
    case "observe":
      visible = c.view !== "hidden" && c.view !== "disabled";
      sample();
      return;
    case "catalog":
      return structuredClone(
        data.items
          .filter(
            (e) => data.prefs.launcher.discover || e.custom || e.position !== null || e.recent,
          )
          .map((e) => ({
            ...e,
            available: e.available && (e.custom || data.prefs.launcher.discover),
          })),
      );
    case "launch": {
      const e = data.items.find((i) => i.id === c.id);
      const next = () => Math.max(-1, ...data.items.map((i) => i.position ?? -1)) + 1;
      if (c.action === "icon") return null;
      if (["web", "app", "file", "folder"].includes(c.action)) {
        if (c.action === "web" && !/^https?:\/\//i.test(c.address || "")) throw "Invalid website";
        data.items.push({
          ...example(c.name || `Sample ${c.action}`, 10),
          kind: c.action,
          custom: true,
          position: next(),
        });
      } else if (e) {
        switch (c.action) {
          case "open":
            if (!e.available) throw "Unavailable";
            e.recent = Date.now();
            trim();
            notify("Preview launch");
            break;
          case "favorite":
            e.position = next();
            break;
          case "unfavorite":
            e.position = null;
            e.pinned = false;
            break;
          case "pin":
            e.pinned = !e.pinned;
            break;
          case "remove":
            data.items = data.items.filter((i) => i !== e);
            break;
          case "forget":
            e.recent = null;
            break;
          case "up":
          case "down": {
            const items = data.items
              .filter((i) => i.pinned === e.pinned && i.position !== null)
              .sort((a, b) => Number(a.position) - Number(b.position));
            const other = items[items.indexOf(e) + (c.action === "up" ? -1 : 1)];
            if (other) [other.position, e.position] = [e.position, other.position];
          }
        }
      }
      save();
      return true;
    }
    case "timer": {
      update();
      const t = data.timer,
        p = data.prefs.focus;
      switch (c.action) {
        case "select":
        case "reset":
        case "cancel": {
          if (c.action === "select" && active(t)) throw "Cancel active timer first";
          const mode = c.mode ?? t.mode;
          data.timer = {
            ...initial,
            mode,
            duration:
              mode === "stopwatch"
                ? 0
                : mode === "pomodoro"
                  ? p.minutes * 60000
                  : c.action === "reset"
                    ? t.duration
                    : (c.seconds ?? 300) * 1000,
          };
          break;
        }
        case "lap":
          t.laps.push(t.elapsed);
          break;
        case "skip":
          if (t.phase === "focus") {
            t.phase = t.round >= p.rounds ? "long" : "short";
            t.duration = p[t.phase] * 60000;
            t.status = p.autoBreak ? "running" : "idle";
          } else {
            t.round = t.phase === "long" ? 1 : t.round + 1;
            t.phase = "focus";
            t.duration = p.minutes * 60000;
            t.status = p.autoFocus ? "running" : "idle";
          }
          t.elapsed = 0;
          break;
        default:
          if (t.status === "finished") t.elapsed = 0;
          if (t.mode === "pomodoro" && t.status === "idle")
            t.duration = (t.phase === "focus" ? p.minutes : p[t.phase]) * 60000;
          t.status =
            c.action === "pause" || (c.action === "toggle" && t.status === "running")
              ? "paused"
              : "running";
      }
      data.timer.saved = Date.now();
      save();
      update();
      return structuredClone(data.timer);
    }
  }
}
