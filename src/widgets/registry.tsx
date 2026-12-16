import { lazy, type ComponentType } from "react";
import {
  Folder,
  Clipboard,
  NotebookPen,
  LayoutGrid,
  Timer,
  Activity,
  Music2,
  Files,
  CalendarDays,
  ListChecks,
  ArrowDownToLine,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Activity as Item } from "../engine/activities";
import { initial } from "../settings/model";

export interface WidgetProps {
  widget: Widget;
  showDescription: boolean;
}
export interface Widget {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  sample: string;
  compact?: string;
  priority: number;
  permissions: readonly string[];
  capabilities: readonly string[];
  Expanded: ComponentType<WidgetProps>;
  activate?: (present: (item: Item) => void) => undefined | (() => void);
}
const Placeholder = lazy(() => import("./Placeholder"));
const Shelf = lazy(() => import("./Shelf"));
const History = lazy(() => import("./History"));
const Notes = lazy(() => import("./Notes"));
const Launcher = lazy(() => import("./Launcher"));
const Focus = lazy(() => import("./Focus"));
const System = lazy(() => import("./System"));
const entries: [string, string, LucideIcon, string, string][] = [
  ["shelf", "File Shelf", Folder, "A temporary space for files", "3 items"],
  ["clipboard", "Clipboard Manager", Clipboard, "Recent copies in one place", "12 snippets"],
  ["notes", "Quick Notes", NotebookPen, "Capture a thought without switching apps", "Design ideas"],
  ["launcher", "Quick Launcher", LayoutGrid, "Your favorite apps and shortcuts", ""],
  ["focus", "Focus Timer", Timer, "Dedicated time for deep work", ""],
  ["system", "System Monitor", Activity, "A snapshot of device resources", ""],
  ["media", "Media Controls", Music2, "Playback at a glance", "Midnight Drive"],
  ["tools", "Quick File Tools", Files, "Common file operations", "Convert · Rename"],
  ["calendar", "Calendar", CalendarDays, "Your next appointment", "Design review · 2 PM"],
  ["reminders", "Reminders", ListChecks, "Small tasks to remember", "Review the brief"],
  [
    "downloads",
    "Download Monitor",
    ArrowDownToLine,
    "Recent transfer progress",
    "Assets.zip · 68%",
  ],
  ["actions", "Quick Actions", Zap, "Shortcuts for everyday tasks", "3 shortcuts"],
];
export function buildRegistry(widgets: Widget[]) {
  const map = new Map(widgets.map((w) => [w.id, w]));
  if (map.size !== widgets.length || initial.order.some((id) => !map.has(id)))
    throw new Error("Widget registry mismatch");
  return map;
}
export const registry = buildRegistry(
  entries.map(([id, name, icon, description, sample], priority) => ({
    id,
    name,
    icon,
    description,
    sample,
    compact: priority < 6 ? "" : sample,
    priority,
    permissions:
      id === "shelf"
        ? ["selected files"]
        : id === "clipboard"
          ? ["opt-in clipboard"]
          : id === "launcher"
            ? ["selected targets"]
            : id === "system"
              ? ["local counters"]
              : id === "focus"
                ? ["notifications"]
                : [],
    capabilities:
      priority < 3
        ? ["search", "pin", "persist"]
        : id === "launcher"
          ? ["search", "launch", "pin"]
          : id === "focus"
            ? ["timer", "persist"]
            : id === "system"
              ? ["monitor", "alert"]
              : [],
    Expanded:
      id === "shelf"
        ? Shelf
        : id === "clipboard"
          ? History
          : id === "notes"
            ? Notes
            : id === "launcher"
              ? Launcher
              : id === "focus"
                ? Focus
                : id === "system"
                  ? System
                  : Placeholder,
  })),
);
