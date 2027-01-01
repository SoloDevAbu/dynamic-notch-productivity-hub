import { Fragment, lazy, Suspense } from "react";
import {
  Music2,
  Download,
  BatteryCharging,
  Layers,
  LayoutGrid,
  Timer,
  Activity,
} from "lucide-react";
import {
  utility,
  configure as updateUtility,
  stats,
  useUtils,
  type Options,
} from "../utilities/api";
import { names } from "../utilities/metrics";
import { Sheet } from "../hub/ui";
const ToolSettings = lazy(() =>
  import("../widgets/FileTools").then((m) => ({ default: m.ToolSettings })),
);
const Manager = lazy(() => import("../widgets/Launcher").then((m) => ({ default: m.Launcher })));
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Switch from "@radix-ui/react-switch";
import {
  Files,
  Folder,
  Clipboard,
  NotebookPen,
  HardDrive,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  MousePointer2,
  PanelsTopLeft,
  Monitor,
  Info,
  Palette,
  X,
  Eye,
  EyeOff,
  ChevronRight,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { useHub } from "../engine/state";
import { change, native } from "../engine/bridge";
import { choices, initial, visible, type Settings as Preferences } from "./model";
import ranges from "./ranges.json";
import { registry } from "../widgets/registry";
import { bytes, configure, request, useData, failure, refresh, type Module } from "../hub/api";
import defaults from "../hub/defaults.json";
import { Clear } from "../hub/ui";
const Notices = lazy(async () => {
  const licenses = await import("../../docs/THIRD_PARTY_LICENSES.md?raw");
  return { default: () => <pre>{licenses.default}</pre> };
});
import "./settings.css";
const LiveSettings = lazy(() => import("../live/Settings"));
import { CalendarDays, ListChecks, Zap } from "lucide-react";
const PersonalSettings = lazy(() => import("../personal/Settings"));
const Transfer = lazy(() => import("../studio/Transfer"));
const Extensions = lazy(() => import("../studio/Extensions"));
const Look = lazy(() => import("../studio/Look"));
const Profiles = lazy(() => import("../studio/ProfileSettings"));
const Flows = lazy(() => import("../studio/Flows"));
const pages = {
  General: SlidersHorizontal,
  Appearance: Palette,
  Behaviour: MousePointer2,
  Display: Monitor,
  Widgets: PanelsTopLeft,
  Profiles: PanelsTopLeft,
  Workflows: Layers,
  Extensions: LayoutGrid,
  "File Shelf": Folder,
  Clipboard,
  "Quick Notes": NotebookPen,
  "Quick Launcher": LayoutGrid,
  "Focus Timer": Timer,
  "System Monitor": Activity,
  "Quick File Tools": Files,
  "Media Controls": Music2,
  "Download Monitor": Download,
  "Battery Activities": BatteryCharging,
  "Live Activities": Layers,
  Calendar: CalendarDays,
  Reminders: ListChecks,
  "Quick Actions": Zap,
  "Import & export": Files,
  Storage: HardDrive,
  About: Info,
};
type Page = keyof typeof pages;
const groups: Partial<Record<Page, string>> = {
  General: "Preferences",
  Profiles: "Workspace",
  "File Shelf": "Tools",
  "Media Controls": "Activities",
  "Import & export": "Data & support",
};
type BoolKey = {
  [K in keyof Preferences]: Preferences[K] extends boolean ? K : never;
}[keyof Preferences];

function Row({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <div className="row">
      <div>
        {title}
        {detail && <small>{detail}</small>}
      </div>
      {children}
    </div>
  );
}
function Toggle({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (next: boolean) => void;
}) {
  return (
    <Switch.Root aria-label={label} className="switch" checked={value} onCheckedChange={set}>
      <Switch.Thumb />
    </Switch.Root>
  );
}
function Flag({ id, title, detail }: { id: BoolKey; title: string; detail?: string }) {
  const value = useHub((state) => state.settings[id]);
  return (
    <Row title={title} detail={detail}>
      <Toggle label={title} value={value} set={(next) => change({ [id]: next })} />
    </Row>
  );
}
function Range({
  id,
  title,
  unit = "px",
}: {
  id: keyof typeof ranges;
  title: string;
  unit?: string;
}) {
  const value = useHub((state) => state.settings[id]);
  const [min, max] = ranges[id];
  return (
    <Row title={title}>
      <label className="slider">
        <input
          aria-label={title}
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => change({ [id]: e.target.valueAsNumber })}
        />
        <output>
          {value} {unit}
        </output>
      </label>
    </Row>
  );
}
function Choice({
  id,
  title,
  options,
}: {
  id: keyof Preferences;
  title: string;
  options: [string, string][];
}) {
  const value = useHub((state) => state.settings[id]);
  return (
    <Row title={title}>
      <select
        aria-label={title}
        value={String(value)}
        onChange={(e) => change({ [id]: e.target.value })}
      >
        {options.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </Row>
  );
}
const labels = (items: string[]): [string, string][] =>
  items.map((key) => [key, key[0].toUpperCase() + key.slice(1)]);

function Widgets() {
  const s = useHub((state) => state.settings);
  function move(index: number, delta: number) {
    const order = s.order.slice();
    const [id] = order.splice(index, 1);
    order.splice(index + delta, 0, id);
    change({ order });
  }
  function toggle(key: "hidden" | "disabled", id: string) {
    change({ [key]: s[key].includes(id) ? s[key].filter((k) => k !== id) : [...s[key], id] });
  }
  return (
    <>
      <Choice
        title="Default widget"
        id="defaultWidget"
        options={visible(s).map((id) => [id, registry.get(id)?.name ?? id])}
      />
      <p>Hide a widget to remove it from navigation. Manage clipboard recording separately.</p>
      {s.order.map((id, i) => {
        const w = registry.get(id);
        if (!w) return null;
        const hidden = s.hidden.includes(id);
        return (
          <div key={id} className="widget-row">
            <div>
              <w.icon size={17} />
              <strong>{w.name}</strong>
              <select
                aria-label={`Icon for ${w.name}`}
                value={s.widgetSettings[id]?.glyph ?? ""}
                onChange={(e) =>
                  change({
                    widgetSettings: {
                      ...s.widgetSettings,
                      [id]: {
                        showDescription: s.widgetSettings[id]?.showDescription ?? true,
                        glyph: e.target.value || undefined,
                      },
                    },
                  })
                }
              >
                <option value="">Auto</option>
                {Array.from("★◆●✿✓✦♫").map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!i}
                aria-label={`Move ${w.name} up`}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                disabled={i === s.order.length - 1}
                aria-label={`Move ${w.name} down`}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                aria-label={(hidden ? "Show " : "Hide ") + w.name}
                onClick={() => toggle("hidden", id)}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
              <Toggle
                label={`Enable ${w.name}`}
                value={!s.disabled.includes(id)}
                set={() => toggle("disabled", id)}
              />
            </div>
            <label>
              <input
                type="checkbox"
                checked={s.widgetSettings[id]?.showDescription ?? true}
                onChange={(e) =>
                  change({
                    widgetSettings: {
                      ...s.widgetSettings,
                      [id]: { ...s.widgetSettings[id], showDescription: e.target.checked },
                    },
                  })
                }
              />{" "}
              Show description in tooltip
            </label>
          </div>
        );
      })}
    </>
  );
}
function PageContent({ page }: { page: Page }) {
  const s = useHub((state) => state.settings);
  const env = useHub((state) => state.environment);
  const [reset, confirm] = useState(false);
  const display = env?.displays.find((d) => d.id === env.selected.id);
  switch (page) {
    case "General":
      return (
        <>
          <Flag id="enabled" title="Enable notch" />
          <Flag
            id="startup"
            title="Launch at startup"
            detail={
              native ? "Start automatically when you sign in." : "Simulated in browser preview."
            }
          />
          <Flag
            id="tray"
            title="Show tray icon"
            detail="Reopen Dynamic Notch to recover settings."
          />
          <Choice id="initial" title="Default state" options={labels(choices.initial)} />
          <Row title="Reset preferences" detail="Restore appearance, widgets and behaviour.">
            <Button
              className="reset"
              onClick={() => {
                if (reset) {
                  change(initial);
                  confirm(false);
                } else confirm(true);
              }}
            >
              {reset ? "Confirm reset" : "Restore defaults"}
            </Button>
          </Row>
          {reset && (
            <button type="button" onClick={() => confirm(false)}>
              Cancel
            </button>
          )}
        </>
      );
    case "Appearance":
      return (
        <>
          <Suspense fallback={null}>
            <Look />
          </Suspense>
          <h3>Interface</h3>
          <Choice id="theme" title="Settings theme" options={labels(choices.theme)} />
          <Row title="Accent colour">
            <div className="swatches">
              {["#b5a2ff", "#79baff", "#67dfb0", "#ffbf70", "#ff889e"].map((color) => (
                <button
                  type="button"
                  key={color}
                  aria-label={color}
                  aria-pressed={s.accent === color}
                  style={{ background: color }}
                  onClick={() => change({ accent: color })}
                />
              ))}
              <input
                aria-label="Custom accent"
                type="color"
                value={s.accent}
                onChange={(e) => change({ accent: e.target.value })}
              />
            </div>
          </Row>
          <h3>Size & shape</h3>
          <Range id="width" title="Collapsed width" />
          <Range id="height" title="Collapsed height" />
          <Range id="panelWidth" title="Expanded width" />
          <Range id="panelHeight" title="Expanded height" />
          <Range id="radius" title="Corner radius" />
          <h3>Animation</h3>
          <Range id="speed" title="Animation speed" unit="%" />
          <Range id="intensity" title="Animation intensity" unit="%" />
          <Flag
            id="reduced"
            title="Reduce motion"
            detail="System reduced motion is always respected."
          />
        </>
      );
    case "Behaviour":
      return (
        <>
          <Flag id="hover" title="Expand on hover" />
          <Range id="hoverDelay" title="Hover delay" unit="ms" />
          <Flag id="click" title="Expand on click" />
          <Flag id="keyboard" title="Global shortcut" />
          <Choice
            id="shortcut"
            title="Shortcut"
            options={choices.shortcut.map((key) => [
              key,
              key.replace(
                "CommandOrControl",
                env?.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl",
              ),
            ])}
          />
          <Flag
            id="drag"
            title="Expand on drag"
            detail="Accept file and folder drops on the notch."
          />
          <Flag id="autoCollapse" title="Automatically collapse" />
          <Range id="collapseDelay" title="Collapse delay" unit="ms" />
          <Flag id="pinned" title="Pin expanded state" />
          <Choice
            id="fullscreen"
            title="In full-screen apps"
            options={labels(choices.fullscreen)}
          />
        </>
      );
    case "Display":
      return (
        <>
          <Choice
            id="display"
            title="Display"
            options={[
              ["auto", "Automatic"],
              ["primary", "Primary"],
              ...(env?.displays ?? []).map((d, i): [string, string] => [
                d.id,
                `${i + 1} · ${d.name}`,
              ]),
            ]}
          />
          <Suspense fallback={null}>
            <Look display />
          </Suspense>
          <Row title="Physical notch" detail={display?.name}>
            <span>
              {display?.cutout ? `${display.cutout} × ${display.inset} pt` : "None detected"}
            </span>
          </Row>
          <Flag
            id="virtual"
            title="Force virtual notch"
            detail="Ignore the built-in camera housing."
          />
          <Range id="offsetX" title="Horizontal offset" />
          <Range id="offsetY" title="Vertical offset" />
          <Row title="Recover position">
            <Button
              className="reset"
              onClick={() => change({ display: "primary", enabled: true, offsetX: 0, offsetY: 0 })}
            >
              Center on primary
            </Button>
          </Row>
        </>
      );
    case "Widgets":
      return <Widgets />;
    case "File Shelf":
      return <ModuleSettings module="shelf" />;
    case "Clipboard":
      return <ModuleSettings module="clipboard" />;
    case "Quick Notes":
      return <ModuleSettings module="notes" />;
    case "Quick Launcher":
      return <UtilitySettings key={page} section="launcher" />;
    case "Focus Timer":
      return <UtilitySettings key={page} section="focus" />;
    case "Quick File Tools":
      return (
        <Suspense fallback={null}>
          <ToolSettings />
        </Suspense>
      );
    case "System Monitor":
      return <UtilitySettings key={page} section="system" />;
    case "Download Monitor":
    case "Battery Activities":
    case "Live Activities":
    case "Media Controls":
      return (
        <Suspense fallback={null}>
          <LiveSettings page={page} />
        </Suspense>
      );
    case "Calendar":
    case "Reminders":
    case "Quick Actions":
      return (
        <Suspense fallback={null}>
          <PersonalSettings page={page} />
        </Suspense>
      );
    case "Extensions":
      return (
        <Suspense fallback={null}>
          <Extensions />
        </Suspense>
      );
    case "Profiles":
      return (
        <Suspense fallback={null}>
          <Profiles />
        </Suspense>
      );
    case "Workflows":
      return (
        <Suspense fallback={null}>
          <Flows />
        </Suspense>
      );
    case "Import & export":
      return (
        <Suspense fallback={null}>
          <Transfer />
        </Suspense>
      );
    case "Storage":
      return <Storage />;
    case "About":
      return (
        <>
          <Row title="Dynamic Notch" detail="Offline productivity hub · Release candidate">
            <span>v{env?.version}</span>
          </Row>
          <Row title="Platform">
            <span>
              {env?.platform} · {env?.selected.scale}×
            </span>
          </Row>
          <Row title="Local diagnostics" detail={env?.diagnostic || "No startup errors reported."}>
            <span>{env?.displays.length} display(s)</span>
          </Row>
          <details>
            <summary>Open-source licenses</summary>
            <Suspense fallback={null}>
              <Notices />
            </Suspense>
          </details>
        </>
      );
  }
}

export default function Settings({ close }: { close?: () => void }) {
  const [page, setPage] = useState<Page>("General");
  const theme = useHub((s) => s.settings.theme);
  const dialog = useRef<HTMLDialogElement>(null);
  const modal = Boolean(close);
  useEffect(() => {
    if (!modal) return;
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [modal]);
  const body = (
    <div className="prefs" data-theme={theme}>
      <aside>
        <strong>
          <i aria-hidden="true" />
          Dynamic Notch
        </strong>
        {(Object.keys(pages) as Page[]).map((key) => {
          const Icon = pages[key];
          return (
            <Fragment key={key}>
              {groups[key] && <small>{groups[key]}</small>}
              <button
                type="button"
                title={key}
                aria-label={key}
                aria-current={page === key ? "page" : undefined}
                onClick={() => setPage(key)}
              >
                <Icon />
                <span>{key}</span>
                {page === key && <ChevronRight />}
              </button>
            </Fragment>
          );
        })}
      </aside>
      <main key={page} data-page={page}>
        <header>
          <h2>{page}</h2>
          {close && (
            <button type="button" aria-label="Close settings" onClick={close}>
              <X />
            </button>
          )}
        </header>
        <PageContent page={page} />
      </main>
    </div>
  );
  return close ? (
    <dialog ref={dialog} onCancel={close} aria-label="Settings">
      {body}
    </dialog>
  ) : (
    body
  );
}

function ModuleSettings({ module }: { module: Module }) {
  const prefs = useData((s) => s.prefs),
    ready = useData((s) => s.ready);
  const c = prefs.clipboard;
  if (!ready) return <p>Storage unavailable</p>;
  const values: Record<string, unknown> = prefs[module];
  function flag(key: string, label: string, detail?: string) {
    return (
      <Row title={label} detail={detail}>
        <Toggle
          label={label}
          value={!!values[key]}
          set={(value) => void configure(module, { [key]: value })}
        />
      </Row>
    );
  }
  function choice(key: string, label: string, options: (string | number)[], unit = "") {
    return (
      <Row title={label}>
        <select
          aria-label={label}
          value={String(values[key])}
          onChange={(e) =>
            void configure(module, {
              [key]: typeof options[0] === "number" ? Number(e.target.value) : e.target.value,
            })
          }
        >
          {options.map((v) => (
            <option key={v} value={v}>
              {v === 0
                ? "Never"
                : String(v)
                    .replace("CommandOrControl", "Ctrl / ⌘")
                    .replace(/^./, (a) => a.toUpperCase()) + unit}
            </option>
          ))}
        </select>
      </Row>
    );
  }
  return (
    <>
      {module === "shelf" && (
        <>
          {flag(
            "managed",
            "Managed copies",
            "Copy new items into local storage. Up to 512 MB and 10,000 entries per item.",
          )}
          {flag("thumbnails", "Show image thumbnails")}
          {flag("grid", "Grid view")}
          {choice("sort", "Sort by", ["created", "title", "size"])}
        </>
      )}
      {module === "clipboard" && (
        <>
          <p>
            {native
              ? "Copies are stored locally without encryption."
              : "Browser preview saves simulated text pastes only."}{" "}
            Filters can miss sensitive data. Windows checks the clipboard owner. macOS estimates the
            source from the frontmost app.
          </p>
          <Row
            title="Record clipboard"
            detail="Only new copies are captured. Hiding the widget keeps recording active. Turning this off retains saved history."
          >
            <Toggle
              label="Record clipboard"
              value={c.enabled}
              set={(enabled) => void configure("clipboard", { enabled, paused: false })}
            />
          </Row>
          {c.enabled && flag("paused", "Pause recording")}
          {flag(
            "sensitive",
            "Skip potentially sensitive text",
            "Also skips common password managers and detectable confidential formats regardless of this setting.",
          )}
          <Row
            title="Excluded apps"
            detail="Comma-separated app names or bundle IDs. Unknown sources are skipped when set."
          >
            <input
              className="reset"
              aria-label="Excluded apps"
              maxLength={500}
              placeholder="Example, Mail"
              key={c.exclude}
              defaultValue={c.exclude}
              onBlur={(e) => void configure("clipboard", { exclude: e.currentTarget.value })}
            />
          </Row>
          <Row title="Record types">
            <div className="checks">
              {defaults.clipboard.types.map((type) => (
                <label key={type}>
                  <input
                    type="checkbox"
                    checked={c.types.includes(type)}
                    onChange={(e) =>
                      void configure("clipboard", {
                        types: e.target.checked
                          ? [...c.types, type]
                          : c.types.filter((k) => k !== type),
                      })
                    }
                  />
                  {type}
                </label>
              ))}
            </div>
          </Row>
          {choice("mb", "Maximum size per copy", [1, 2, 4, 8, 16], " MB")}
          {choice("interval", "macOS check interval", [250, 500, 750, 1000, 2000, 5000], " ms")}
        </>
      )}
      {module !== "notes" && (
        <>
          {choice("limit", "Maximum unpinned items", [10, 25, 50, 100, 200, 500, 1000])}
          {choice("days", "Expire unpinned items", [0, 1, 3, 7, 14, 30, 90, 365], " days")}
          <p>
            Lower limits take effect immediately. Pin items to keep them. Expiration removes managed
            copies permanently.
          </p>
        </>
      )}
      {module === "clipboard" && (
        <Row title="Saved history">
          <Clear module="clipboard" all />
        </Row>
      )}
      {module === "notes" && (
        <>
          {flag("markdown", "Markdown by default")}
          {flag(
            "preview",
            "Open Markdown in preview",
            "New notes always open in the editor. External media and links stay inactive.",
          )}
          {choice("font", "Editor font size", [11, 12, 13, 14, 15, 16, 18, 20], " px")}
          {choice("sort", "Sort by", ["created", "modified"])}
          {choice("shortcut", "New note shortcut", [
            "Off",
            "CommandOrControl+Alt+N",
            "Alt+Shift+Q",
            "CommandOrControl+Shift+M",
          ])}
        </>
      )}
      <Row title="Module preferences">
        <Button className="reset" onClick={() => void configure(module, defaults[module])}>
          Reset preferences
        </Button>
      </Row>
    </>
  );
}
function Storage() {
  const [busy, setBusy] = useState(false);
  async function backup(restore: boolean) {
    setBusy(true);
    try {
      const result = await request<number | boolean | null>({ op: "backup", restore });
      if (result !== null)
        status(restore ? `Added ${result} records. Existing records were kept.` : "Backup saved");
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  }
  const [usage, set] = useState<Record<string, number>>({});
  const [message, status] = useState("");
  const revision = useData((s) => s.revision);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh sizes on changes
  useEffect(() => {
    request<Record<string, number>>({ op: "usage" }).then(set).catch(failure);
  }, [revision]);
  return (
    <>
      <p>
        Local data sizes include managed copies, saved clipboard items and note text. The database
        also includes indexes and reusable space.
      </p>
      {Object.entries(usage).map(([k, v]) => (
        <Row key={k} title={k[0].toUpperCase() + k.slice(1)}>
          <span>{bytes(v)}</span>
        </Row>
      ))}
      <Row
        title="Backup and restore"
        detail={
          native
            ? "Notes, focus history, local events, tasks and lists. Plaintext JSON up to 32 MiB. Restore skips existing IDs."
            : "Requires the desktop app and a native file picker."
        }
      >
        <Button disabled={!native || busy} onClick={() => void backup(false)}>
          Back up
        </Button>
        <Button disabled={!native || busy} onClick={() => void backup(true)}>
          Restore
        </Button>
      </Row>
      <Row title="Temporary files" detail="Sweep expired items and unused attachments.">
        <Button
          className="reset"
          onClick={() =>
            request({ op: "clean" })
              .then(() => {
                refresh();
                status("Cleanup complete");
              })
              .catch(failure)
          }
        >
          Clean up
        </Button>
      </Row>
      <Row title="Clear shelf">
        <Clear module="shelf" />
      </Row>
      <Row title="Clipboard">
        <Clear module="clipboard" all />
      </Row>
      <Row title="Quick Notes">
        <Button
          className="reset"
          onClick={() =>
            request<boolean>({ op: "export", markdown: true })
              .then((ok) => {
                if (ok) status("Exported notes");
              })
              .catch(failure)
          }
        >
          Export all notes
        </Button>
      </Row>
      <p role="status">{message}</p>
    </>
  );
}
function UtilitySettings({ section }: { section: keyof Options }) {
  const prefs = useUtils((s) => s.prefs),
    ready = useUtils((s) => s.ready);
  const [confirm, ask] = useState(false);
  if (!ready) return <p>Storage unavailable</p>;
  const values = prefs[section] as Record<string, boolean | number | string | string[]>;
  function patch(key: string, v: boolean | string | number) {
    void updateUtility(section, { [key]: v });
  }
  function flag(key: string, label: string, detail?: string) {
    return (
      <Row title={label} detail={detail}>
        <Toggle label={label} value={!!values[key]} set={(v) => patch(key, v)} />
      </Row>
    );
  }
  function number(key: string, label: string, min: number, max: number) {
    const current = Number(values[key]);
    return (
      <Row title={label}>
        <input
          className="numeric"
          key={current}
          aria-label={label}
          type="number"
          required
          defaultValue={current}
          min={min}
          max={max}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            if (!e.target.validity.valid) e.target.value = String(current);
            else if (e.target.valueAsNumber !== current) patch(key, e.target.valueAsNumber);
          }}
        />
      </Row>
    );
  }
  function keys(list: string[]) {
    return (
      <Row title="Global shortcut">
        <select
          aria-label="Global shortcut"
          value={String(values.shortcut)}
          onChange={(e) => patch("shortcut", e.target.value)}
        >
          {["Off", ...list].map((k) => (
            <option key={k} value={k}>
              {k.replace("CommandOrControl", "Cmd/Ctrl")}
            </option>
          ))}
        </select>
      </Row>
    );
  }
  if (section === "launcher")
    return (
      <>
        {keys(["CommandOrControl+Alt+Space", "Alt+Shift+L", "CommandOrControl+Shift+K"])}
        {flag(
          "discover",
          "Discover installed applications",
          "Index standard app directories at startup or on refresh.",
        )}
        {flag("fuzzy", "Fuzzy search")}
        {number("recent", "Recent items (0–50)", 0, 50)}
        <h3>Favourites and shortcuts</h3>
        <Suspense fallback={null}>
          <Manager manage />
        </Suspense>
      </>
    );
  if (section === "focus")
    return (
      <>
        {keys(["CommandOrControl+Alt+T", "Alt+Shift+T", "CommandOrControl+Shift+F"])}
        {number("minutes", "Focus minutes", 1, 180)}
        {number("short", "Short break minutes", 1, 180)}
        {number("long", "Long break minutes", 1, 180)}
        {number("rounds", "Sessions until long break", 1, 20)}
        {flag("autoBreak", "Auto-start breaks")}
        {flag("autoFocus", "Auto-start focus")}
        {flag("notifications", "Completion notifications")}
        {flag("sound", "Play completion chime")}
        {flag("compact", "Show active timer in notch")}
        <Row title="Focus sessions" detail="Daily and weekly statistics use local time.">
          <Button onClick={() => ask(true)}>Clear history</Button>
        </Row>
        {confirm && (
          <Sheet title="Clear all focus history?" close={() => ask(false)}>
            <button
              type="button"
              onClick={() =>
                void utility({ op: "clearHistory" })
                  .then(stats)
                  .then(() => ask(false))
                  .catch(failure)
              }
            >
              Delete sessions
            </button>
          </Sheet>
        )}
      </>
    );
  const m = prefs.system;
  function select(field: "metrics" | "compact" | "alerts", options: Record<string, string>) {
    const selected: string[] = m[field];
    return (
      <div className="choices">
        {Object.entries(options).map(([k, label]) => {
          const checked = selected.includes(k);
          return (
            <label key={k}>
              <input
                type="checkbox"
                checked={checked}
                disabled={field === "compact" && !checked && selected.length >= 3}
                onChange={() => {
                  const next = checked ? selected.filter((v) => v !== k) : [...selected, k];
                  void updateUtility(
                    "system",
                    field === "metrics"
                      ? { metrics: next, compact: m.compact.filter((id) => next.includes(id)) }
                      : { [field]: next },
                  );
                }}
              />
              {label}
            </label>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <h3>Enabled metrics</h3>
      {select("metrics", names)}
      <h3>Compact notch · up to three</h3>
      {select("compact", Object.fromEntries(m.metrics.map((k) => [k, names[k]])))}
      {number("interval", "Sampling interval (seconds)", 1, 60)}
      {number("history", "Chart history (seconds, up to 300 samples)", 15, 600)}
      {flag(
        "background",
        "Monitor while hidden",
        "Sample at most every 30 seconds. Otherwise monitoring pauses.",
      )}
      <h3>Notch alerts</h3>
      {select("alerts", {
        charging: "Charging",
        battery: "Low battery",
        cpu: "High CPU",
        memory: "High RAM",
        disk: "Low disk space",
      })}
      {flag(
        "notifications",
        "Also send desktop notifications",
        "Alerts require the corresponding metric to be enabled.",
      )}
      {number("cooldown", "Alert cooldown (seconds)", 30, 86400)}
      {number("battery", "Low battery (%)", 1, 100)}
      {number("cpu", "High CPU (%)", 1, 100)}
      {number("memory", "High RAM (%)", 1, 100)}
      {number("disk", "Low free space (%)", 1, 100)}
    </>
  );
}
