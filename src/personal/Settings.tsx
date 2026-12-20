import { useCallback, useEffect, useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import { Pin, EyeOff, ArrowUp, ArrowDown, X } from "lucide-react";
import { failure } from "../hub/api";
import { subscribeCatalog, useUtils } from "../utilities/api";
import { effective, useStudio } from "../studio/model";
import { call, configure, usePersonal, type Prefs } from "./api";
import { label } from "./Actions";
function modify(a: string[], key: string) {
  return a.includes(key) ? a.filter((s) => s !== key) : [...a, key];
}
function Key({ id, p }: { id: string; p: Prefs }) {
  return (
    <select
      aria-label={`Shortcut ${id}`}
      value={p.keys[id] ?? 0}
      onChange={(e) => {
        const keys = { ...p.keys };
        delete keys[id];
        if (+e.target.value) keys[id] = +e.target.value;
        void configure({ keys });
      }}
    >
      <option value={0}>Off</option>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
        <option key={n} value={n} disabled={Object.values(p.keys).includes(n) && p.keys[id] !== n}>
          Alt+Shift+{n}
        </option>
      ))}
    </select>
  );
}
function Manage({ p, os }: { p: Prefs; os: string }) {
  const entries = useUtils((s) => s.catalog),
    [apple, set] = useState<string[]>([]);
  useEffect(subscribeCatalog, []);
  const add = (key: string, title: string) => {
    if (key && !p.order.includes(key))
      void configure({ order: [...p.order, key], names: { ...p.names, [key]: title } });
  };
  return (
    <>
      <p>
        Add apps, folders and websites in Quick Launcher, then choose a shortcut here. Pinned
        actions appear first.
      </p>
      <div className="row">
        Launcher shortcuts
        <select
          aria-label="Add launcher action"
          value=""
          onChange={(e) => add(`app:${e.target.value}`, e.target.selectedOptions[0].text)}
        >
          <option value="" disabled>
            Add action…
          </option>
          {entries
            .filter((v) => v.available && !p.order.includes(`app:${v.id}`))
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
        </select>
      </div>
      {os === "macos" && (
        <div className="row">
          <button
            type="button"
            onClick={() => void call<string[]>({ op: "shortcuts" }).then(set).catch(failure)}
          >
            List Apple Shortcuts
          </button>
          <select
            aria-label="Apple Shortcut"
            value=""
            onChange={(e) => add(`apple:${e.target.value}`, e.target.value)}
          >
            <option value="" disabled>
              Select…
            </option>
            {apple.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </div>
      )}
      {p.order.map((key, i) => {
        const name = label(key, p, os);
        const move = (j: number) => {
          const order = p.order.slice();
          [order[i], order[j]] = [order[j], order[i]];
          void configure({ order });
        };
        return (
          <div className="row action-row" key={key}>
            <span>{name}</span>
            <Key id={key} p={p} />
            <button
              type="button"
              aria-label={`Pin ${name}`}
              aria-pressed={p.pins.includes(key)}
              onClick={() => configure({ pins: modify(p.pins, key) })}
            >
              <Pin />
            </button>
            <button
              type="button"
              aria-label={`Hide ${name}`}
              aria-pressed={p.hidden.includes(key)}
              onClick={() => configure({ hidden: modify(p.hidden, key) })}
            >
              <EyeOff />
            </button>
            <button
              type="button"
              aria-label={`Move up ${name}`}
              disabled={!i}
              onClick={() => move(i - 1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              aria-label={`Move down ${name}`}
              disabled={i === p.order.length - 1}
              onClick={() => move(i + 1)}
            >
              <ArrowDown />
            </button>
            {key.includes(":") && (
              <button
                type="button"
                aria-label={`Remove ${name}`}
                onClick={() => {
                  const names = { ...p.names },
                    keys = { ...p.keys };
                  delete names[key];
                  delete keys[key];
                  const drop = (a: string[]) => a.filter((k) => k !== key);
                  void configure({
                    names,
                    keys,
                    order: drop(p.order),
                    hidden: drop(p.hidden),
                    pins: drop(p.pins),
                  });
                }}
              >
                <X />
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
export default function PersonalSettings({ page }: { page: string }) {
  const prefs = usePersonal((s) => s.prefs),
    os = usePersonal((s) => s.platform);
  const p = effective(prefs, useStudio().layout);
  const [calendars, set] = useState<{ id: string; title: string }[] | null>([]);
  const load = useCallback(
    (ask: boolean) =>
      call<{ id: string; title: string }[]>({ op: "calendars", ask })
        .then(set)
        .catch(() => set(null)),
    [],
  );
  useEffect(() => {
    if (os === "macos" && p.external && page === "Calendar") void load(false);
  }, [os, p.external, page, load]);
  const toggle = (title: string, key: "hour24" | "monday" | "notify" | "compact" | "external") => (
    <div className="row">
      {title}
      <Switch.Root
        className="switch"
        aria-label={title}
        checked={p[key]}
        onCheckedChange={(v) => configure({ [key]: v })}
      >
        <Switch.Thumb />
      </Switch.Root>
    </div>
  );
  const minutes = (title: string, key: "lead" | "snooze") => (
    <div className="row">
      {title}
      <select
        aria-label={title}
        value={p[key]}
        onChange={(e) => configure({ [key]: +e.target.value })}
      >
        {[1, 5, 10, 15, 30, 60].map((n) => (
          <option key={n} value={n}>
            {n} min
          </option>
        ))}
      </select>
    </div>
  );
  if (page === "Quick Actions") return <Manage p={p} os={os} />;
  return (
    <>
      {page === "Calendar" ? (
        <>
          {toggle("Start week on Monday", "monday")}
          {toggle("24-hour time", "hour24")}
          {minutes("Default event alert", "lead")}
          <p>
            Local events and ICS files work offline. Imported links only open when you choose Join.
          </p>
          {os === "macos" ? (
            <>
              {toggle("Read Apple calendars", "external")}
              {p.external && (
                <>
                  <div className="row">
                    <span>
                      {calendars === null
                        ? "No access. Check Privacy & Security."
                        : "Only selected calendars are shown."}
                    </span>
                    <button type="button" onClick={() => load(true)}>
                      Request access
                    </button>
                  </div>
                  {calendars?.map((c) => (
                    <label key={c.id} className="row">
                      {c.title}
                      <input
                        type="checkbox"
                        checked={p.calendars.includes(c.id)}
                        onChange={() => configure({ calendars: modify(p.calendars, c.id) })}
                      />
                    </label>
                  ))}
                </>
              )}
            </>
          ) : (
            <p>Apple calendars are available on macOS only. Use ICS for Windows calendars.</p>
          )}
        </>
      ) : (
        <>
          <div className="row">
            New reminder shortcut
            <Key id="reminder" p={p} />
          </div>
          {minutes("Snooze for", "snooze")}
          <p>
            Reminders stay on this device. Keep Dynamic Notch running for timely alerts. Missed
            deadlines are grouped on restart.
          </p>
        </>
      )}
      {toggle("Calendar and task activities", "compact")}
      {toggle("Desktop notifications", "notify")}
    </>
  );
}
