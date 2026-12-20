import { engine, useHub } from "../engine/state";
import { openSettings } from "../engine/bridge";
import { configure, useData, failure, quick } from "../hub/api";
import { useLive, configure as live } from "../live/api";
import { utility, timerState, type Timer } from "../utilities/api";
import { call, usePersonal, open, reminder } from "./api";
export function run(key: string, confirmed = false, task = "") {
  void perform(key, confirmed, task).catch(failure);
}
async function perform(key: string, confirmed: boolean, task: string) {
  if (key.startsWith("flow:") || key.startsWith("profile:"))
    return (await import("../studio/runner")).activate(key);
  const { platform } = usePersonal.getState();
  if (!confirmed && (key === "sleep" || key === "lock" || key.startsWith("apple:"))) {
    if (open("actions")) usePersonal.setState({ confirm: key });
    return;
  }
  switch (key) {
    case "note":
      return quick();
    case "reminder":
      return reminder();
    case "hide":
      return engine.send(useHub.getState().mode === "hidden" ? "show" : "hide");
    case "preferences":
      return openSettings();
    case "focus":
    case "countdown": {
      if (!open("focus")) return;
      await utility({
        op: "timer",
        action: "select",
        mode: key === "focus" ? "pomodoro" : "countdown",
        seconds: 300,
      });
      timerState(await utility<Timer>({ op: "timer", action: "start" }));
      usePersonal.setState({ task });
      break;
    }
    case "pause": {
      const p = useData.getState().prefs.clipboard;
      if (!p.enabled) throw "Recording is disabled";
      return configure("clipboard", { paused: !p.paused });
    }
    case "dnd":
      return live({ dnd: !useLive.getState().prefs.dnd });
    case "launcher":
    case "calendar":
    case "downloads":
    case "tools":
    case "shelf":
    case "clipboard":
      open(key);
      return;
    default:
      if (key.startsWith("app:")) await utility({ op: "launch", id: key.slice(4), action: "open" });
      else if (platform === "windows" || platform === "macos")
        await call({ op: "system", action: key, confirmed });
      else throw "Desktop action unavailable";
  }
  engine.present({
    id: "quick-result",
    priority: 2,
    progress: 100,
    title: task ? `Focus · ${task}` : "Action sent",
    expires: Date.now() + 2200,
  });
}
