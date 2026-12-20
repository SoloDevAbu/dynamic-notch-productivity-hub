import * as Switch from "@radix-ui/react-switch";
import { useLive, send, configure, type Options } from "./api";
export default function LiveSettings({ page }: { page: string }) {
  const p = useLive((s) => s.prefs),
    folders = useLive((s) => s.folders),
    media = useLive((s) => s.media);
  const flag = (key: keyof Options, title: string, detail?: string) => (
    <div className="row">
      <div>
        {title}
        {detail && <small>{detail}</small>}
      </div>
      <Switch.Root
        aria-label={title}
        className="switch"
        checked={Boolean(p[key])}
        onCheckedChange={(v) => configure({ [key]: v })}
      >
        <Switch.Thumb />
      </Switch.Root>
    </div>
  );
  const choose = (key: keyof Options, title: string, options: number[], unit = "") => (
    <div className="row">
      {title}
      <select
        aria-label={title}
        value={Number(p[key])}
        onChange={(e) => configure({ [key]: Number(e.target.value) })}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {n + unit}
          </option>
        ))}
      </select>
    </div>
  );
  switch (page) {
    case "Media Controls":
      return (
        <>
          {flag(
            "media",
            "Connect media players",
            "Use system sessions on Windows. On Mac, allow Automation for supported running players.",
          )}
          <div className="row">
            Preferred player
            <select
              aria-label="Preferred player"
              value={p.preferred}
              onChange={(e) => configure({ preferred: e.target.value })}
            >
              <option value="">Automatic</option>
              {[...new Set([p.preferred, ...(media?.sessions.map((s) => s.source) ?? [])])]
                .filter(Boolean)
                .map((name) => (
                  <option key={name}>{name}</option>
                ))}
            </select>
          </div>
          {flag("art", "Album artwork", "Local session thumbnails only")}
          {flag("colors", "Use artwork colours")}
          {flag("indicator", "Compact playback indicator")}
          {flag("progress", "Show timeline and seek")}
          {flag("animate", "Playback animations")}
          {flag("changes", "Track and playback activities")}
          {media?.message && (
            <div className="row">
              {media.message}
              <button type="button" onClick={() => send({ op: "retry" })}>
                Retry
              </button>
            </div>
          )}
        </>
      );
    case "Download Monitor":
      return (
        <>
          {flag(
            "downloads",
            "Monitor downloads",
            "Watch for supported temporary files and renames without reading browser data.",
          )}
          {flag("standard", "Default Downloads folder")}
          {folders.map((name, index) => (
            <div className="row" key={name}>
              <small style={{ overflowWrap: "anywhere" }}>{name}</small>
              <button type="button" onClick={() => send({ op: "remove", index })}>
                Remove
              </button>
            </div>
          ))}
          <div className="row">
            Additional folders
            <button type="button" onClick={() => send({ op: "folder" })}>
              Add folder
            </button>
          </div>
          {choose("retention", "Keep recent files", [0, 5, 10, 20, 50, 100])}
          {flag("transfer", "Show transfer details")}
          {flag("completed", "Completion activities")}
          <div className="row">
            Leave files in place
            <button type="button" onClick={() => send({ op: "clear" })}>
              Clear history
            </button>
          </div>
        </>
      );
    case "Battery Activities":
      return (
        <>
          {flag(
            "battery",
            "Battery activities",
            "Use the system monitor to show power changes. Replaces its basic battery alerts.",
          )}
          {choose(
            "low",
            "Low battery",
            [10, 15, 20, 25, 30, 40].filter((n) => n > p.critical),
            "%",
          )}
          {choose(
            "critical",
            "Critical battery",
            [3, 5, 10, 15].filter((n) => n < p.low),
            "%",
          )}
          {choose("cooldown", "Repeat cooldown", [0, 30, 60, 120, 300, 600, 1800], " s")}
          {flag("connected", "Adapter connected")}
          {flag("disconnected", "Adapter disconnected")}
          {flag("charging", "Charging started")}
          {flag("full", "Charging complete")}
          {flag("warning", "Low battery warning")}
          {flag("urgent", "Critical battery warning")}
          {flag("milestones", "25%, 50% and 75% milestones")}
          {flag("saver", "Power saver changes")}
        </>
      );
    default:
      return (
        <>
          {flag(
            "dnd",
            "Do Not Disturb",
            "Silence temporary notch activities. Running tasks remain accessible.",
          )}
          {flag("quietFullscreen", "Silence in full screen")}
          {flag("labels", "Compact track titles")}
          {choose("indicators", "Maximum indicators", [1, 2, 3, 4, 5])}
          {flag("auto", "Dismiss automatically")}
          {choose("duration", "Activity duration", [1500, 3000, 4500, 6000, 10000, 20000], " ms")}
          <h3>Priority by activity</h3>
          {Object.entries(p.priority).map(([key, value]) => (
            <div className="row" key={key}>
              <span style={{ textTransform: "capitalize" }}>{key}</span>
              <select
                aria-label={`${key} priority`}
                value={value}
                onChange={(e) =>
                  configure({ priority: { ...p.priority, [key]: Number(e.target.value) } })
                }
              >
                {["Off", "1 · Lowest", "2", "3", "4", "5 · Highest"].map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </>
      );
  }
}
