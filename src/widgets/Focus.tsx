import { useEffect } from "react";
import * as motion from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { Pause, Play, RotateCcw, SkipForward, Flag, X } from "lucide-react";
import { Tool } from "../hub/ui";
import { failure } from "../hub/api";
import { useHub } from "../engine/state";
import { active, clock, display, duration, stats, timerAction, useUtils } from "../utilities/api";

function lap(ms: number) {
  return `${clock(ms)}.${String(ms % 1000).padStart(3, "0")}`;
}
import { usePersonal } from "../personal/api";
export default function Focus() {
  const task = usePersonal((s) => s.task);
  const t = useUtils((s) => s.timer),
    p = useUtils((s) => s.prefs.focus),
    history = useUtils((s) => s.stats);
  const minimal = useReducedMotion(),
    reduced = useHub((s) => s.settings.reduced);
  useEffect(() => {
    void stats().catch(failure);
  }, []);
  const locked = active(t),
    running = t.status === "running",
    watch = t.mode === "stopwatch",
    focus = t.mode === "pomodoro";
  const progress = watch ? (t.elapsed % 60000) / 60000 : t.elapsed / duration(t, p);
  const title = running ? "Pause" : t.status === "paused" ? "Resume" : "Start";
  return (
    <div className="hub timer-ui">
      {task && locked && <span className="notice">{task}</span>}
      <div className="mode-tabs">
        {(["pomodoro", "countdown", "stopwatch"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            disabled={locked && mode !== t.mode}
            aria-pressed={mode === t.mode}
            onClick={() => {
              if (mode !== t.mode) void timerAction("select", mode);
            }}
          >
            {mode[0].toUpperCase() + mode.slice(1)}
          </button>
        ))}
      </div>
      <div className="time-grid">
        <div className="dial">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle r="46" cx="50" cy="50" stroke="#242428" />
            <motion.circle
              r="46"
              cx="50"
              cy="50"
              stroke="var(--accent)"
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: Math.max(0.006, watch ? progress : 1 - progress) }}
              transition={{ duration: minimal || reduced ? 0 : 0.3 }}
            />
          </svg>
          <small>
            {focus
              ? { focus: "Focus", short: "Short break", long: "Long break" }[t.phase]
              : watch
                ? "Elapsed"
                : "Remaining"}
          </small>
          <strong data-long={display(t, p).length > 5} role="timer">
            {display(t, p)}
          </strong>
          <small>{focus ? `Session ${t.round} / ${p.rounds}` : t.status}</small>
        </div>
        <div className="timer-actions">
          {focus ? (
            <div className="focus-stats">
              <span>
                Today <b>{history.day / 60000} min</b>
              </span>
              <span>
                Last 7 days <b>{history.week / 60000} min</b>
              </span>
              <span>
                Sessions this week <b>{history.count}</b>
              </span>
            </div>
          ) : watch ? (
            <div className="laps">
              {t.laps.length
                ? t.laps
                    .map((ms, i) => ({ ms, number: i + 1 }))
                    .reverse()
                    .map(({ ms, number }) => (
                      <span key={number}>
                        Lap {number}
                        <b>{lap(ms)}</b>
                      </span>
                    ))
                : "Record laps while running"}
            </div>
          ) : (
            <div className="presets">
              <div>
                {[1, 5, 10, 15, 30].map((m) => (
                  <button
                    type="button"
                    key={m}
                    disabled={locked}
                    aria-pressed={t.duration === m * 60000}
                    onClick={() => void timerAction("select", "countdown", m * 60)}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void timerAction(
                    "select",
                    "countdown",
                    Number(new FormData(e.currentTarget).get("seconds")),
                  );
                }}
              >
                <input
                  aria-label="Custom seconds"
                  type="number"
                  required
                  name="seconds"
                  min={1}
                  max={86400}
                  placeholder="Seconds"
                  disabled={locked}
                />
                <button type="submit" disabled={locked}>
                  Set
                </button>
              </form>
            </div>
          )}
          <div className="time-controls">
            <Tool
              label={title}
              active
              icon={running ? Pause : Play}
              click={() => void timerAction("toggle")}
            >
              {title}
            </Tool>
            <Tool label="Reset" icon={RotateCcw} click={() => void timerAction("reset")} />
            {focus && (
              <Tool label="Skip phase" icon={SkipForward} click={() => void timerAction("skip")} />
            )}
            {watch && (
              <Tool
                label="Lap"
                icon={Flag}
                disabled={!running || t.laps.length >= 200}
                click={() => void timerAction("lap")}
              />
            )}
            {locked && (
              <Tool label="Cancel timer" icon={X} click={() => void timerAction("cancel")} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
