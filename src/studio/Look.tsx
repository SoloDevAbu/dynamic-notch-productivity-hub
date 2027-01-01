import { useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { dimensions, outline } from "../engine/animation";
import { Puppy } from "../Puppy";
import { change } from "../engine/bridge";
import { useHub } from "../engine/state";
import { choices, initial, type Settings } from "../settings/model";
import { saveStudio, useStudio } from "./model";
import "./studio.css";
const themes: Record<string, string[]> = {
  "Pure Black": ["#000000", "#b5a2ff"],
  Midnight: ["#0d152a", "#7ed6ff"],
  Graphite: ["#222328", "#f8ba89"],
  Frosted: ["#23363e", "#a4f3ee"],
  Minimal: ["#101010", "#ececee"],
};
export function geometry(s: Settings) {
  const { width, height, panelWidth, panelHeight, offsetX, offsetY, radius } = s;
  return { width, height, panelWidth, panelHeight, offsetX, offsetY, radius };
}
function Preview({ settings: s }: { settings: Settings }) {
  const screen = useHub((v) => v.environment?.selected);
  const reduced = useReducedMotion();
  const { width, height, borderBottomLeftRadius } = dimensions("idle", s, screen, Infinity);
  return (
    <div className="theme-sample">
      <div
        className="sample-shell"
        style={{
          width,
          height,
          paddingTop: screen?.inset ?? 0,
          backgroundColor: s.paint,
          clipPath: outline(width, height, borderBottomLeftRadius, !!screen?.cutout),
        }}
      >
        <Puppy alert={false} reduced={s.reduced || !!reduced} />
      </div>
      <div className="preview-caption">
        <span>Live preview</span>
        <span>
          {width} × {height} px
        </span>
      </div>
    </div>
  );
}
export default function Look({ display = false }: { display?: boolean }) {
  const s = useHub((v) => v.settings),
    id = useHub((v) => v.environment?.selected.id);
  const { screens = {} } = useStudio();
  if (display)
    return (
      <div className="studio">
        <div className="studio-line">
          <span>
            Current display<small>Store dimensions and position for this screen.</small>
          </span>
          <button
            type="button"
            disabled={!id}
            onClick={() => id && saveStudio({ screens: { ...screens, [id]: geometry(s) } })}
          >
            Remember layout
          </button>
          {id && screens[id] && (
            <button type="button" onClick={() => change(geometry(screens[id] as Settings))}>
              Apply layout
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const next = { ...screens };
              if (id) delete next[id];
              saveStudio({ screens: next }, geometry(initial));
            }}
          >
            Reset layout
          </button>
        </div>
      </div>
    );
  function option(k: "navigation" | "compactStyle" | "gesture", text: string) {
    return (
      <label>
        {text}{" "}
        <select aria-label={text} value={s[k]} onChange={(e) => change({ [k]: e.target.value })}>
          {choices[k].map((v) => (
            <option key={v} value={v}>
              {v[0].toUpperCase() + v.slice(1)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="studio">
      <Preview settings={s} />
      <h3>Notch style</h3>
      <div className="theme-grid">
        {Object.entries(themes).map(([name, [paint, accent]]) => (
          <button
            type="button"
            key={name}
            aria-pressed={s.paint === paint && s.accent === accent}
            onClick={() => change({ paint, accent })}
          >
            <span style={{ background: paint, color: accent }} aria-hidden="true">
              <i />
              <Check />
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="look-controls">
        <label>
          Surface{" "}
          <input
            type="color"
            value={s.paint}
            onChange={(e) =>
              change({
                paint: e.target.value.replace(/[\da-f]{2}/gi, (h) =>
                  Math.min(63, parseInt(h, 16)).toString(16).padStart(2, "0"),
                ),
              })
            }
          />
        </label>
        {option("navigation", "Navigation")}
        {option("compactStyle", "Activity")}
        <button
          type="button"
          onClick={() =>
            change({
              paint: initial.paint,
              accent: initial.accent,
              navigation: "icons",
              compactStyle: "standard",
            })
          }
        >
          Reset style
        </button>
      </div>
      <div className="look-controls">
        {option("gesture", "Click")}
        <button
          type="button"
          aria-pressed={s.speed === 78 && s.intensity === 12}
          onClick={() => change({ speed: 78, intensity: 12 })}
        >
          Gentle
        </button>
        <button
          type="button"
          aria-pressed={s.speed === 140 && s.intensity === 55}
          onClick={() => change({ speed: 140, intensity: 55 })}
        >
          Snappy
        </button>
        <button
          type="button"
          onClick={() => change({ speed: 100, intensity: 50, gesture: "single", reduced: false })}
        >
          Reset motion
        </button>
      </div>
    </div>
  );
}
