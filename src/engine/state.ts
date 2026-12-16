import { create } from "zustand";
import { initial, visible, type Settings } from "../settings/model";
import { current, register, type Activity } from "./activities";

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
}));
const { getState: get, setState: set } = useHub;

export function createEngine() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let holds = 0;
  let ongoing = false;
  let queue: Activity[] = [];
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
      // The two compact faces have identical frames. Motion may have no resize to finish.
      phase:
        s.mode === "hidden" ||
        (["compact", "activity"].includes(s.mode) && ["compact", "activity"].includes(mode))
          ? mode
          : "transitioning",
      generation: s.generation + 1,
    });
  }
  function rest() {
    move(get().activity ? "activity" : ongoing ? "compact" : base);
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
          timer = setTimeout(() => move("expanded"), s.hoverDelay);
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
        if (mode === "activity") {
          queue = [];
          refresh();
        } else if (mode !== "hidden") rest();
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
      case "endDrop":
        if (mode === "drop") {
          if (beforeDrop === "expanded") move("expanded");
          else rest();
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
    const activity = current(queue, Date.now());
    set({ activity });
    if (activity) expiry = setTimeout(refresh, Math.max(1, activity.expires - Date.now()));
    else queue = [];
    if (!["expanded", "drop", "hidden"].includes(get().mode)) rest();
  }
  return {
    send,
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
      queue = register(queue, item);
      refresh();
    },
    configure(settings: Settings, start = false) {
      const old = get();
      const reset =
        start ||
        old.settings.initial !== settings.initial ||
        settings.enabled !== old.settings.enabled;
      const widget =
        visible(settings).includes(old.widget) &&
        old.settings.defaultWidget === settings.defaultWidget
          ? old.widget
          : settings.defaultWidget;
      set({ settings, widget });
      if (reset) {
        base = settings.initial === "compact" ? "compact" : "idle";
        manualHidden = false;
        if (settings.initial === "idle" && ongoing) rest();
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
      if (
        Boolean(old?.fullscreen) !== environment.fullscreen &&
        get().settings.fullscreen === "hide"
      )
        rest();
    },
    select(widget: string) {
      if (visible(get().settings).includes(widget)) set({ widget });
    },
    dispose() {
      clearTimeout(timer);
      clearTimeout(expiry);
    },
  };
}
export const engine = createEngine();
