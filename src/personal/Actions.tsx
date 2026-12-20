import { effective, useStudio } from "../studio/model";
import { lazy, Suspense, memo, useEffect, useMemo } from "react";
import {
  NotebookPen,
  ListChecks,
  Timer,
  Clock,
  Folder,
  Clipboard,
  Pause,
  LayoutGrid,
  Files,
  Download,
  CalendarDays,
  Moon,
  Settings,
  EyeOff,
  Monitor,
  Volume2,
  Bluetooth,
  Wifi,
  VolumeX,
  Minus,
  Plus,
  Sun,
  Palette,
  Lock,
  Zap,
  Pin,
} from "lucide-react";
import { engine } from "../engine/state";
import { useLive } from "../live/api";
import { openSettings } from "../engine/bridge";
import { useData } from "../hub/api";
import { usePersonal, type Prefs } from "./api";
import { run } from "./run";
import "./personal.css";
const actions: Record<string, [string, typeof Zap]> = {
  note: ["Quick note", NotebookPen],
  reminder: ["Reminder", ListChecks],
  focus: ["Start focus", Timer],
  countdown: ["5 min timer", Clock],
  shelf: ["File Shelf", Folder],
  clipboard: ["Clipboard", Clipboard],
  pause: ["Pause copies", Pause],
  launcher: ["Launcher", LayoutGrid],
  tools: ["File tools", Files],
  downloads: ["Transfers", Download],
  calendar: ["Schedule", CalendarDays],
  dnd: ["Do not disturb", Moon],
  preferences: ["Preferences", Settings],
  hide: ["Hide notch", EyeOff],
  settings: ["OS settings", Settings],
  display: ["Display settings", Monitor],
  sound: ["Sound settings", Volume2],
  bluetooth: ["Bluetooth settings", Bluetooth],
  wifi: ["Wi-Fi settings", Wifi],
  mute: ["Toggle mute", VolumeX],
  volumeDown: ["Volume down", Minus],
  volumeUp: ["Volume up", Plus],
  brightness: ["Display settings", Sun],
  appearance: ["Appearance settings", Palette],
  concentration: ["Focus settings", Moon],
  lock: ["Lock screen", Lock],
  sleep: ["Sleep", Moon],
};
export const label = (k: string, p: Prefs, os: string) =>
  os === "macos" && k === "lock"
    ? "Lock settings"
    : os === "macos" && k === "appearance"
      ? "Toggle theme"
      : k === "brightness"
        ? "Brightness settings"
        : (actions[k]?.[0] ?? p.names[k]);
export const visibleActions = (p: Prefs) =>
  p.order
    .filter((k) => !p.hidden.includes(k))
    .sort((a, b) => Number(p.pins.includes(b)) - Number(p.pins.includes(a)));
const Tile = memo(function Tile({
  k,
  p,
  keys,
  platform,
  pressed,
  blocked,
}: {
  k: string;
  p: Prefs;
  keys: string[];
  platform: string;
  pressed?: boolean;
  blocked: boolean;
}) {
  const Icon = actions[k]?.[1] ?? Zap;
  const name = k === "pause" && pressed ? "Resume copies" : label(k, p, platform);
  const unavailable =
    blocked ||
    (!["windows", "macos"].includes(platform) &&
      !k.startsWith("app:") &&
      ![
        "note",
        "reminder",
        "focus",
        "countdown",
        "shelf",
        "clipboard",
        "pause",
        "launcher",
        "tools",
        "downloads",
        "calendar",
        "dnd",
        "preferences",
        "hide",
      ].includes(k));
  return (
    <button
      type="button"
      data-pin={p.pins.includes(k)}
      title={name + (unavailable ? " · Unavailable" : p.keys[k] ? ` · Alt+Shift+${p.keys[k]}` : "")}
      disabled={unavailable}
      aria-pressed={pressed}
      onClick={() => run(k)}
      onKeyDown={(e) => {
        const root = e.currentTarget.parentElement;
        if (!root) return;
        const cols = getComputedStyle(root).gridTemplateColumns.split(" ").length;
        const delta: Record<string, number> = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowDown: cols,
          ArrowUp: -cols,
        };
        const step = delta[e.key];
        if (!step) return;
        e.preventDefault();
        for (let i = keys.indexOf(k) + step; i >= 0 && i < keys.length; i += step) {
          const b = root.children[i] as HTMLButtonElement;
          if (!b.disabled) {
            b.focus();
            break;
          }
        }
      }}
    >
      <Icon />
      <span>{name}</span>
      {p.pins.includes(k) && <Pin />}
    </button>
  );
});
const ProfileMenu = lazy(() =>
  import("../studio/ProfileSettings").then((m) => ({ default: m.ProfileMenu })),
);
const FlowPanel = lazy(() => import("../studio/Flows").then((m) => ({ default: m.FlowPanel })));
export default function Actions() {
  const tab = usePersonal((s) => s.actionTab),
    setTab = (actionTab: string) => usePersonal.setState({ actionTab });
  const prefs = usePersonal((s) => s.prefs),
    layout = useStudio().layout;
  const p = useMemo(() => effective(prefs, layout), [prefs, layout]),
    platform = usePersonal((s) => s.platform),
    confirm = usePersonal((s) => s.confirm),
    dnd = useLive((s) => s.prefs.dnd),
    clip = useData((s) => s.prefs.clipboard);
  const close = () => usePersonal.setState({ confirm: "" });
  useEffect(() => {
    if (confirm) return engine.hold();
  }, [confirm]);
  useEffect(
    () => () => {
      usePersonal.setState({ confirm: "" });
    },
    [],
  );
  const keys = useMemo(() => visibleActions(p), [p]);
  return (
    <div className="hub planner">
      {confirm ? (
        <div className="nothing">
          <strong>Run {label(confirm, p, platform)}?</strong>
          <span>This may interrupt your work.</span>
          <div className="tools">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button
              className="accept"
              type="button"
              onClick={() => {
                close();
                run(confirm, true);
              }}
            >
              Confirm
            </button>
          </div>
        </div>
      ) : tab === "flows" ? (
        <Suspense fallback={null}>
          <FlowPanel />
        </Suspense>
      ) : (
        <div className="results action-grid">
          {keys.map((k) => (
            <Tile
              key={k}
              k={k}
              p={p}
              keys={keys}
              platform={platform}
              pressed={k === "dnd" ? dnd : k === "pause" ? clip.paused : undefined}
              blocked={k === "pause" && !clip.enabled}
            />
          ))}
        </div>
      )}
      <div className="foot">
        <Suspense fallback={null}>
          <ProfileMenu />
        </Suspense>
        <button
          type="button"
          aria-pressed={tab === "flows"}
          onClick={() => setTab(tab === "flows" ? "" : "flows")}
        >
          {tab === "flows" ? "Actions" : "Workflows"}
        </button>
        <button type="button" onClick={openSettings}>
          Customize
        </button>
      </div>
    </div>
  );
}
