import { extensions } from "../studio/packages";
import { createElement, lazy, type ComponentType } from "react";
import {
  CalendarDays,
  ListChecks,
  Zap,
  Folder,
  Clipboard,
  Files,
  Music2,
  Download,
  NotebookPen,
  LayoutGrid,
  Timer,
  Activity,
  type LucideIcon,
} from "lucide-react";
import type { Activity as Item } from "../engine/activities";
import { initial } from "../settings/model";

export interface Widget {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  priority: number;
  permissions: readonly string[];
  capabilities: readonly string[];
  Expanded: ComponentType;
  activate?: (present: (item: Item) => void) => undefined | (() => void);
}
const Shelf = lazy(() => import("./Shelf"));
const History = lazy(() => import("./History"));
const Notes = lazy(() => import("./Notes"));
const Launcher = lazy(() => import("./Launcher"));
const Focus = lazy(() => import("./Focus"));
const FileTools = lazy(() => import("./FileTools"));
const System = lazy(() => import("./System"));
const entries: [string, string, LucideIcon, string, ComponentType, string[], string[]][] = [
  [
    "shelf",
    "File Shelf",
    Folder,
    "Keep temporary files and folders close",
    Shelf,
    ["selected files"],
    ["search", "pin", "persist"],
  ],
  [
    "clipboard",
    "Clipboard Manager",
    Clipboard,
    "Browse recent copies",
    History,
    ["opt-in clipboard"],
    ["search", "pin", "persist"],
  ],
  [
    "notes",
    "Quick Notes",
    NotebookPen,
    "Capture and edit notes",
    Notes,
    [],
    ["search", "pin", "persist"],
  ],
  [
    "launcher",
    "Quick Launcher",
    LayoutGrid,
    "Open apps and shortcuts",
    Launcher,
    ["selected targets"],
    ["search", "launch", "pin"],
  ],
  [
    "focus",
    "Focus Timer",
    Timer,
    "Manage focus and breaks",
    Focus,
    ["notifications"],
    ["timer", "persist"],
  ],
  [
    "system",
    "System Monitor",
    Activity,
    "See local resource usage",
    System,
    ["local counters"],
    ["monitor", "alert"],
  ],
  [
    "tools",
    "Quick File Tools",
    Files,
    "Work with images, archives and PDFs",
    FileTools,
    ["selected files"],
    ["process", "cancel", "export"],
  ],
  [
    "media",
    "Now Playing",
    Music2,
    "Control local media sessions",
    lazy(() => import("../live/Media")),
    ["media sessions"],
    ["playback", "seek"],
  ],
  [
    "downloads",
    "Downloads",
    Download,
    "Follow downloads and move files to the shelf",
    lazy(() => import("../live/Downloads")),
    ["selected folders"],
    ["monitor", "shelf"],
  ],
  [
    "calendar",
    "Calendar",
    CalendarDays,
    "Plan your day",
    lazy(() => import("../personal/Calendar")),
    ["optional calendars"],
    ["persist", "import"],
  ],
  [
    "tasks",
    "Reminders",
    ListChecks,
    "Tasks and lists",
    lazy(() => import("../personal/Tasks")),
    ["notifications"],
    ["persist", "snooze"],
  ],
  [
    "actions",
    "Quick Actions",
    Zap,
    "Control your desktop",
    lazy(() => import("../personal/Actions")),
    ["selected shortcuts"],
    ["launch"],
  ],
];
export function buildRegistry(widgets: Widget[]) {
  const map = new Map(widgets.map((w) => [w.id, w]));
  if (map.size !== widgets.length || initial.order.some((id) => !map.has(id)))
    throw new Error("Widget registry mismatch");
  return map;
}
export const registry = buildRegistry(
  entries.map(([id, name, icon, description, Expanded, permissions, capabilities], priority) => ({
    id,
    name,
    icon,
    description,
    Expanded,
    permissions,
    capabilities,
    priority,
  })),
);

const Extension = lazy(() => import("../studio/Extension"));
let source: ReturnType<typeof extensions> | undefined;
const slots = new Map<string, Widget>();
export function resolveWidget(id: string, raw: string) {
  if (!id.startsWith("ext:")) return registry.get(id);
  const entries = extensions(raw);
  if (entries !== source) {
    slots.clear();
    source = entries;
  }
  const m = entries.get(id);
  if (m && !slots.has(id))
    slots.set(id, {
      id,
      name: m.name,
      icon: LayoutGrid,
      description: m.name,
      permissions: [m.permission],
      capabilities: [m.kind],
      priority: registry.size + slots.size,
      Expanded: () => createElement(Extension, { id }),
    });
  return slots.get(id);
}
