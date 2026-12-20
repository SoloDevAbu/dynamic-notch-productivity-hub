import { useEffect, useState } from "react";
import {
  BatteryFull,
  Wifi,
  Monitor,
  Settings as Gear,
  Command,
  PanelsTopLeft,
  AudioLines,
} from "lucide-react";
import { engine, useHub } from "../engine/state";
import { setPreviewHandler } from "../engine/bridge";
import { validate, initial } from "../settings/model";
import { Notch } from "../Notch";
import Settings from "../settings/Settings";
import "./desktop.css";

function restore() {
  try {
    const raw = localStorage.getItem("notch-preview");
    if (raw) return validate(JSON.parse(raw));
  } catch {}
  return { ...initial, initial: "expanded" };
}
const layouts = ["macOS", "Windows", "MacBook"];
export default function Desktop() {
  const [platform, setPlatform] = useState(layouts[0]);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const { settings: s, mode } = useHub();
  useEffect(() => {
    engine.configure(restore(), true);
    setPreviewHandler(() => setOpen(true));
    setReady(true);
    return () => {
      engine.dispose();
      setPreviewHandler(() => {});
    };
  }, []);
  useEffect(() => {
    function simulate() {
      const builtIn = {
        id: "built-in",
        name: `${platform} display`,
        width: innerWidth,
        height: innerHeight,
        cutout: platform === "MacBook" ? 174 : 0,
        inset: platform === "MacBook" ? 32 : 0,
        scale: devicePixelRatio,
      };
      const external = {
        ...builtIn,
        id: "external",
        name: "External display",
        cutout: 0,
        inset: 0,
      };
      const selected = s.display === external.id ? external : builtIn;
      engine.environment({
        displays: [builtIn, external],
        selected: s.virtual ? { ...selected, cutout: 0, inset: 0 } : selected,
        platform,
        fullscreen: false,
        diagnostic: "Browser simulation · local preferences",
        version: "1.3.0-rc.1",
      });
    }
    simulate();
    addEventListener("resize", simulate);
    return () => removeEventListener("resize", simulate);
  }, [platform, s.display, s.virtual]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (open) return;
      const [mod, , key] = s.shortcut.split("+");
      const modifier = mod === "Alt" ? e.altKey : e.metaKey || e.ctrlKey;
      if (s.keyboard && modifier && e.shiftKey && (e.code === key || e.code === `Key${key}`)) {
        e.preventDefault();
        engine.send("toggle");
      }
    }
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [s.keyboard, s.shortcut, open]);
  function choose(state: string) {
    if (state === "activity") {
      engine.send("idle");
      engine.present({
        id: "sample",
        title: "Sample transfer",
        priority: 2,
        progress: 68,
        expires: Date.now() + 4500,
      });
    } else if (state === "expanded") engine.send("expand");
    else if (state === "drop") engine.send("drop");
    else if (state === "idle" || state === "compact") engine.send(state);
  }
  const windows = platform === "Windows";
  return (
    <div className={windows ? "desktop windows" : "desktop"}>
      <button
        type="button"
        className="wallpaper"
        aria-label="Desktop"
        tabIndex={-1}
        onPointerDown={() => engine.send("outside")}
      />
      <div className="menubar" aria-hidden>
        <span>{windows ? <PanelsTopLeft /> : <AudioLines />} Dynamic Notch</span>
        <span>
          <Wifi />
          <BatteryFull /> 9:41{windows ? " AM" : ""}
        </span>
      </div>
      {ready && <Notch />}
      <fieldset className="controls" aria-label="Preview controls">
        <label className="platform" title="Simulated display">
          {windows ? <Monitor /> : <Command />}
          <span>{platform}</span>
          <select
            aria-label="Simulated display"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
          >
            {layouts.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <div className="states">
          {["idle", "compact", "expanded", "drop", "activity"].map((key) => (
            <button
              type="button"
              key={key}
              disabled={!s.enabled || (key === "drop" && !s.drag)}
              aria-pressed={mode === key}
              onClick={() => choose(key)}
            >
              {key}
            </button>
          ))}
        </div>
        <button
          type="button"
          title="Preview settings"
          aria-label="Preview settings"
          onClick={() => setOpen(true)}
        >
          <Gear />
        </button>
      </fieldset>
      {open && <Settings close={() => setOpen(false)} />}
    </div>
  );
}
