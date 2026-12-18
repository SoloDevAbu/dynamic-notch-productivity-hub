import { Pause, Play } from "lucide-react";
import { active, display, duration, timerAction, useUtils } from "./api";
import { names, reading } from "./metrics";
import { useHub } from "../engine/state";

export function CompactUtility({ children }: { children: React.ReactNode }) {
  const t = useUtils((s) => s.timer),
    p = useUtils((s) => s.prefs),
    m = useUtils((s) => s.history.at(-1));
  const widget = useHub((state) => state.widget);
  const settings = useHub((state) => state.settings);
  const timerFace = useHub((s) => s.activity?.id === "timer");
  if (
    timerFace &&
    active(t) &&
    p.focus.compact &&
    !settings.disabled.includes("focus") &&
    !settings.hidden.includes("focus")
  ) {
    const running = t.status === "running",
      Icon = running ? Pause : Play;
    return (
      <div className="compact timer-mini">
        <strong>
          {t.mode === "pomodoro"
            ? t.phase === "focus"
              ? "Pomodoro"
              : "Break"
            : t.mode === "countdown"
              ? "Countdown"
              : "Stopwatch"}
        </strong>
        <progress
          max={duration(t, p.focus) || 60000}
          value={t.duration ? t.elapsed : t.elapsed % 60000}
        />
        <b>{display(t, p.focus)}</b>
        <button
          type="button"
          aria-label={running ? "Pause" : "Resume"}
          onClick={(e) => {
            e.stopPropagation();
            void timerAction("toggle");
          }}
        >
          <Icon size={15} />
        </button>
      </div>
    );
  }
  if (widget === "system" && p.system.compact.length)
    return (
      <div className="compact metric-mini">
        {p.system.compact.map((id) => (
          <span key={id}>
            {names[id]} <b>{reading(m, id)}</b>
          </span>
        ))}
      </div>
    );
  return children;
}
