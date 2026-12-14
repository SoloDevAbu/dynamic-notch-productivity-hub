import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Switch from "@radix-ui/react-switch";
import {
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
import licenses from "../../docs/THIRD_PARTY_LICENSES.md?raw";
import "./settings.css";
const pages = {
  General: SlidersHorizontal,
  Appearance: Palette,
  Behaviour: MousePointer2,
  Display: Monitor,
  Widgets: PanelsTopLeft,
  About: Info,
};
type Page = keyof typeof pages;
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
      <p>Preview widgets use sample content. Hide a widget to remove it from navigation.</p>
      {s.order.map((id, i) => {
        const w = registry.get(id);
        if (!w) return null;
        const hidden = s.hidden.includes(id);
        return (
          <div key={id} className="widget-row">
            <div>
              <w.icon size={17} />
              <strong>{w.name}</strong>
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
                      [id]: { showDescription: e.target.checked },
                    },
                  })
                }
              />{" "}
              Show details
            </label>
          </div>
        );
      })}
    </>
  );
}
function PageContent({ page }: { page: Page }) {
  const { settings: s, environment: env } = useHub();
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
          <Range id="width" title="Collapsed width" />
          <Range id="height" title="Collapsed height" />
          <Range id="panelWidth" title="Expanded width" />
          <Range id="panelHeight" title="Expanded height" />
          <Range id="radius" title="Corner radius" />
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
          <Flag id="drag" title="Expand on drag" detail="Preview only. No files are read." />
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
    case "About":
      return (
        <>
          <Row title="Dynamic Notch" detail="Offline productivity hub · Phase 1">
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
            <pre>{licenses}</pre>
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
        <strong>Dynamic Notch</strong>
        {(Object.keys(pages) as Page[]).map((key) => {
          const Icon = pages[key];
          return (
            <button
              type="button"
              key={key}
              aria-label={key}
              aria-current={page === key ? "page" : undefined}
              onClick={() => setPage(key)}
            >
              <Icon />
              <span>{key}</span>
              {page === key && <ChevronRight />}
            </button>
          );
        })}
      </aside>
      <main key={page}>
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
