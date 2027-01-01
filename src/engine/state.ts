import { extensions } from "../studio/packages";
import { create } from "zustand";
import { initial, visible, type Settings } from "../settings/model";
import liveDefaults from "../live/defaults.json";
import { ranked, category, register, type Activity } from "./activities";

export type Mode = "idle" | "hovered" | "compact" | "expanded" | "drop" | "activity" | "hidden";
type Event =
  | "enter"
  | "leave"
  | "expand"
  | "escape"
  | "toggle"
  | "hide"
  | "show"
  | "drop"
  | "acceptDrop"
  | "endDrop"
  | "outside"
  | "lock"
  | "unlock"
  | "compact"
  | "idle";
export interface Display {
  id: string;
  name: string;
  width: number;
  height: number;
  cutout: number;
  inset: number;
  scale: number;
}
export interface Environment {
  displays: Display[];
  selected: Display;
  platform: string;
  fullscreen: boolean;
  diagnostic: string;
  version: string;
}
interface State {
  settings: Settings;
  widget: string;
  mode: Mode;
  phase: Mode | "transitioning";
  generation: number;
  activity?: Activity;
  activities: Activity[];
  environment?: Environment;
  error: string;
}
export const useHub = create<State>(() => ({
  settings: initial,
  widget: initial.defaultWidget,
  mode: "idle",
  phase: "idle",
  generation: 0,
  error: "",
  activities: [],
}));
const { getState: get, setState: set } = useHub;

export function createEngine() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let holds = 0;
  let ongoing = false;
  let queue: Activity[] = [];
  let prefs = liveDefaults,
    selected = "",
    interrupted = "";
  const dismissed = new Set<string>();
  function quiet() {
    return prefs.dnd || (prefs.quietFullscreen && Boolean(get().environment?.fullscreen));
  }
  function resting(): Mode {
    const a = get().activity;
    return a?.id === "timer" ? "compact" : a ? "activity" : ongoing ? "compact" : base;
  }
  let inside = false,
    locked = false,
    manualHidden = false;
  let base: Mode = "idle",
    beforeDrop: Mode = "idle";
  function move(mode: Mode) {
    clearTimeout(timer);
    const s = get();
    if (
      !s.settings.enabled ||
      manualHidden ||
      (s.environment?.fullscreen && s.settings.fullscreen === "hide")
    )
      mode = "hidden";
    if (s.mode === mode) return;
    set({
      mode,
      // A hover changes the expression, not the window dimensions.
      phase:
        s.mode === "hidden" ||
        (["idle", "hovered"].includes(s.mode) &&
          ["idle", "hovered"].includes(mode) &&
          s.phase === s.mode) ||
        (["compact", "activity"].includes(s.mode) && ["compact", "activity"].includes(mode)) ||
        (["expanded", "drop"].includes(s.mode) &&
          ["expanded", "drop"].includes(mode) &&
          s.phase === s.mode)
          ? mode
          : "transitioning",
      generation: s.generation + 1,
    });
  }
  function rest() {
    move(resting());
  }
  function collapseLater() {
    clearTimeout(timer);
    const { settings, mode } = get();
    if (
      !inside &&
      !locked &&
      !holds &&
      !settings.pinned &&
      settings.autoCollapse &&
      mode === "expanded"
    )
      timer = setTimeout(rest, settings.collapseDelay);
  }
  function send(event: Event) {
    const { mode, settings: s } = get();
    switch (event) {
      case "idle":
      case "compact":
        base = event;
        manualHidden = false;
        move(base);
        break;
      case "hide":
        manualHidden = true;
        locked = false;
        inside = false;
        move("hidden");
        break;
      case "show":
        manualHidden = false;
        rest();
        break;
      case "enter":
        inside = true;
        clearTimeout(timer);
        if (s.hover && ["idle", "compact", "activity", "hovered"].includes(mode)) {
          if (mode === "idle") move("hovered");
          timer = setTimeout(() => {
            const group = get().activity?.group;
            if (
              (group === "media" || group === "downloads") &&
              visible(get().settings).includes(group)
            )
              set({ widget: group });
            move("expanded");
          }, s.hoverDelay);
        }
        break;
      case "leave":
        inside = false;
        clearTimeout(timer);
        if (mode === "hovered") rest();
        else collapseLater();
        break;
      case "outside":
        if (s.autoCollapse && !locked && !holds && !s.pinned && mode === "expanded") rest();
        break;
      case "escape":
        locked = false;
        if ((mode === "activity" || mode === "compact") && get().activity) dismiss();
        else if (mode !== "hidden") rest();
        break;
      case "toggle":
        if (mode === "expanded") rest();
        else send("expand");
        break;
      case "expand":
        manualHidden = false;
        move("expanded");
        break;
      case "drop":
        if (s.drag && visible(s).includes("shelf") && mode !== "hidden" && mode !== "drop") {
          beforeDrop = mode === "hovered" ? base : mode;
          move("drop");
        }
        break;
      case "acceptDrop":
        if (mode === "drop") {
          // An OS drag can suppress pointerenter. Release over the target
          // establishes presence until the next real leave.
          inside = true;
          move("expanded");
        }
        break;
      case "endDrop":
        if (mode === "drop") {
          if (beforeDrop === "expanded") {
            move("expanded");
            collapseLater();
          } else rest();
        }
        break;
      case "lock":
        locked = true;
        clearTimeout(timer);
        break;
      case "unlock":
        if (locked) {
          locked = false;
          collapseLater();
        }
        break;
    }
  }
  function refresh() {
    clearTimeout(expiry);
    const now = Date.now();
    queue = queue.filter((a) => a.expires > now);
    const activities = ranked(queue, prefs, quiet());
    if (interrupted && !activities.some((a) => !a.persistent)) {
      selected = interrupted;
      interrupted = "";
    }
    const picked = activities.find((a) => a.id === selected);
    if (!picked) selected = "";
    const activity = picked ?? activities[0];
    const deadline = Math.min(...queue.map((a) => a.expires));
    if (Number.isFinite(deadline)) expiry = setTimeout(refresh, Math.max(1, deadline - now));
    set({ activity, activities });
    const mode = get().mode;
    if (!["expanded", "drop", "hidden", "hovered"].includes(mode) && mode !== resting()) rest();
  }
  function remove(id: string) {
    dismissed.delete(id);
    if (queue.some((a) => a.id === id)) {
      queue = queue.filter((a) => a.id !== id);
      refresh();
    }
  }
  function dismiss() {
    const a = get().activity;
    if (!a) return;
    queue = queue.filter((i) => i.id !== a.id);
    if (a.persistent) {
      dismissed.add(a.id);
      if (dismissed.size > 32) dismissed.delete([...dismissed][0]);
    }
    refresh();
  }
  function cycle() {
    const { activity, activities } = get();
    if (activity && activities.length > 1) {
      interrupted = "";
      selected = activities[(activities.indexOf(activity) + 1) % activities.length].id;
      refresh();
    }
  }
  return {
    send,
    remove,
    dismiss,
    cycle,
    preferences(next: typeof liveDefaults) {
      if (JSON.stringify(next) === JSON.stringify(prefs)) return;
      if (prefs.battery && !next.battery) queue = queue.filter((a) => !a.id.startsWith("power-"));
      prefs = next;
      if (quiet()) queue = queue.filter((a) => a.persistent);
      if (next.auto) queue = queue.filter((a) => a.persistent || Number.isFinite(a.expires));
      refresh();
    },
    ongoing(value: boolean) {
      if (value === ongoing) return;
      ongoing = value;
      if (["idle", "compact"].includes(get().mode)) rest();
    },
    hold() {
      clearTimeout(timer);
      holds++;
      let active = true;
      return () => {
        if (active) {
          active = false;
          holds--;
          collapseLater();
        }
      };
    },
    finish(generation: number) {
      if (generation === get().generation && get().phase !== get().mode) set({ phase: get().mode });
    },
    present(item: Activity) {
      const group = item.group ?? category(item.id);
      if (item.persistent && dismissed.has(item.id)) return;
      if (!item.persistent) {
        dismissed.delete(item.id);
        if (quiet() || (group && !prefs.priority[group])) {
          remove(item.id);
          return;
        }
      }
      const prior = queue.find((a) => a.id === item.id);
      if (
        prior &&
        prior.progress === item.progress &&
        prior.title === item.title &&
        prior.priority === item.priority &&
        prior.persistent === item.persistent &&
        prior.expires > Date.now()
      )
        return;
      if (!item.persistent) {
        if (selected && queue.some((a) => a.id === selected && a.persistent))
          interrupted = selected;
        selected = "";
      }
      const expires =
        item.persistent || !prefs.auto
          ? Infinity
          : group && prefs.duration !== liveDefaults.duration
            ? Date.now() + prefs.duration
            : item.expires;
      queue = register(queue, { ...item, group, expires });
      refresh();
    },
    configure(settings: Settings, start = false) {
      const old = get();
      const reset =
        start ||
        old.settings.initial !== settings.initial ||
        settings.enabled !== old.settings.enabled;
      const widget =
        (visible(settings).includes(old.widget) || extensions(settings.studio).has(old.widget)) &&
        old.settings.defaultWidget === settings.defaultWidget
          ? old.widget
          : settings.defaultWidget;
      set({ settings, widget });
      if (reset) {
        base = settings.initial === "compact" ? "compact" : "idle";
        manualHidden = false;
        if (settings.initial !== "expanded" && (ongoing || get().activity)) rest();
        else move(settings.initial as Mode);
        if (start) set({ phase: get().mode });
      } else if (!settings.hover && old.settings.hover) {
        clearTimeout(timer);
        if (old.mode === "hovered") rest();
      }
      if (
        !reset &&
        (old.settings.pinned !== settings.pinned ||
          old.settings.autoCollapse !== settings.autoCollapse)
      ) {
        clearTimeout(timer);
        collapseLater();
      }
      if (settings.fullscreen !== old.settings.fullscreen && get().environment?.fullscreen) rest();
    },
    environment(environment: Environment) {
      const old = get().environment;
      set({ environment });
      if (Boolean(old?.fullscreen) !== environment.fullscreen) {
        if (quiet()) queue = queue.filter((a) => a.persistent);
        refresh();
      }
      if (
        Boolean(old?.fullscreen) !== environment.fullscreen &&
        get().settings.fullscreen === "hide"
      )
        rest();
    },
    select(widget: string) {
      if (visible(get().settings).includes(widget) || extensions(get().settings.studio).has(widget))
        set({ widget });
    },
    dispose() {
      clearTimeout(timer);
      clearTimeout(expiry);
      queue = [];
      dismissed.clear();
      selected = interrupted = "";
      ongoing = false;
    },
  };
}
export const engine = createEngine();
