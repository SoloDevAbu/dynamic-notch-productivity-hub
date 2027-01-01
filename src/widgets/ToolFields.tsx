import { useEffect, useState } from "react";
import { engine } from "../engine/state";
import { failure } from "../hub/api";
import { call, subscribe, type Config, type Options, type Plan } from "../hub/fileTools";
import * as Switch from "@radix-ui/react-switch";
export function useConfig() {
  const [config, set] = useState<Config>();
  useEffect(() => {
    let live = true;
    const off = subscribe<Config>("tools-options", (c) => {
      live = false;
      set(c);
    });
    call<Config>({ op: "preferences" })
      .then((c) => {
        if (live) set(c);
      })
      .catch(failure);
    return () => {
      live = false;
      off();
    };
  }, []);
  return [config, set] as const;
}
function NumberBox({
  label,
  value,
  max,
  min = 1,
  change,
}: {
  label: string;
  value: number;
  max: number;
  min?: number;
  change: (x: number) => void;
}) {
  const [text, set] = useState(String(value));
  useEffect(() => set(String(value)), [value]);
  return (
    <input
      aria-label={label}
      type="number"
      min={min}
      max={max}
      value={text}
      onBlur={() => set(String(value))}
      onChange={(e) => {
        set(e.target.value);
        if (e.target.validity.valid && e.target.value) change(Number(e.target.value));
      }}
    />
  );
}
const formats = {
  webp: "WebP · lossless",
  png: "PNG · lossless",
  jpeg: "JPEG",
  bmp: "BMP",
  gif: "GIF · static",
  tiff: "TIFF",
};
const modes = {
  fit: "Fit · locked",
  fill: "Fill · locked",
  crop: "Crop · center",
  stretch: "Stretch · unlocked",
  percent: "Percentage",
};
type Props = {
  o: Options;
  change: (x: Partial<Options>) => void;
  plan?: Plan;
  update?: (x: Partial<Plan>) => void;
};
export function Fields({ o, change, plan, update }: Props) {
  const op = plan?.op;
  const image = !op || ["convert", "resize", "compress"].includes(op);
  function flag(k: keyof Options, label: string) {
    return (
      <div className="row">
        <span>{label}</span>
        <Switch.Root
          aria-label={label}
          className="switch"
          checked={!!o[k]}
          onCheckedChange={(v) => change({ [k]: v })}
        >
          <Switch.Thumb />
        </Switch.Root>
      </div>
    );
  }
  function select(k: "format" | "resize" | "naming", label: string, items: Record<string, string>) {
    return (
      <div className="row">
        {label}
        <select aria-label={label} value={o[k]} onChange={(e) => change({ [k]: e.target.value })}>
          {Object.entries(items).map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <>
      {(!op || op === "resize") && (
        <>
          {select("resize", "Resize mode", modes)}
          {o.resize === "percent" ? (
            <div className="row">
              Scale %
              <NumberBox
                label="Scale percent"
                max={400}
                value={o.percent}
                change={(percent) => change({ percent })}
              />
            </div>
          ) : (
            <div className="row">
              <span>Pixels</span>
              <div className="dimensions">
                <select
                  aria-label="Resolution preset"
                  value=""
                  onChange={(e) => {
                    const [width, height] = e.target.value.split("×").map(Number);
                    change({ width, height });
                  }}
                >
                  <option disabled value="">
                    Presets
                  </option>
                  {["640×480", "1280×720", "1920×1080", "1080×1080", "3840×2160"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <NumberBox
                  label="Width"
                  max={8192}
                  value={o.width}
                  change={(width) => change({ width })}
                />
                ×
                <NumberBox
                  label="Height"
                  max={8192}
                  value={o.height}
                  change={(height) => change({ height })}
                />
              </div>
            </div>
          )}
        </>
      )}
      {image &&
        select(
          "format",
          "Output format",
          op === "compress" ? { jpeg: "JPEG", webp: formats.webp, png: formats.png } : formats,
        )}
      {(!op || op === "imagePdf" || (image && o.format === "jpeg")) && (
        <div className="row">
          JPEG quality
          <div className="dimensions">
            <select
              aria-label="Quality preset"
              value=""
              onChange={(e) => change({ quality: +e.target.value })}
            >
              <option disabled value="">
                Presets
              </option>
              <option value="65">Small · 65</option>
              <option value="84">Balanced · 84</option>
              <option value="95">Fine · 95</option>
            </select>
            <NumberBox
              label="JPEG quality"
              max={100}
              value={o.quality}
              change={(quality) => change({ quality })}
            />
          </div>
        </div>
      )}
      {(!op || op === "imagePdf" || (image && ["jpeg", "gif", "bmp"].includes(o.format))) &&
        flag("flatten", "Allow white background for transparency")}
      {image && flag("strip", "Remove EXIF including GPS")}
      {op === "strip" && (
        <p>Writes a fresh PNG without EXIF or GPS tags. Embedded text in pixels remains visible.</p>
      )}
      {((image && op) || op === "imagePdf") && (
        <p>
          Still images only. Orientation is applied. Other metadata may be lost.
          {op === "imagePdf" && " Pages use JPEG and omit EXIF."}
        </p>
      )}
      {(!op || op === "zip" || op === "gzip") && (
        <div className="row">
          Compression level
          <NumberBox
            label="Compression level"
            min={0}
            max={9}
            value={o.level}
            change={(level) => change({ level })}
          />
        </div>
      )}
      {op === "zip" && (
        <label className="row">
          One ZIP per input
          <input
            type="checkbox"
            checked={plan?.separate}
            onChange={(e) => update?.({ separate: e.target.checked })}
          />
        </label>
      )}
      {(!op || op === "extract" || op === "gunzip") && (
        <>
          <div className="row">
            Unpacked limit (MiB)
            <NumberBox
              label="Unpacked limit"
              max={4096}
              value={o.maxMb}
              change={(maxMb) => change({ maxMb })}
            />
          </div>
          <div className="row">
            ZIP entry limit
            <NumberBox
              label="ZIP entry limit"
              max={10000}
              value={o.entries}
              change={(entries) => change({ entries })}
            />
          </div>
        </>
      )}
      {plan && update && (
        <>
          {op === "split" && (
            <div className="row">
              Split every N pages (0 for ranges)
              <NumberBox
                label="Split interval"
                min={0}
                max={1000}
                value={plan.every}
                change={(every) => update({ every })}
              />
            </div>
          )}
          {op === "rotate" && (
            <div className="row">
              Clockwise
              <select
                aria-label="Clockwise"
                value={plan.degrees}
                onChange={(e) => update({ degrees: +e.target.value })}
              >
                {[90, 180, 270].map((n) => (
                  <option key={n} value={n}>
                    {n}°
                  </option>
                ))}
              </select>
            </div>
          )}
          {(["pages", "remove", "rotate", "reorder"].includes(plan.op) ||
            (op === "split" && !plan.every)) && (
            <label className="row">
              Pages
              <input
                aria-label="Pages"
                maxLength={8192}
                value={plan.pages}
                placeholder={op === "rotate" ? "All pages" : "e.g. 3,1-2"}
                onChange={(e) => update({ pages: e.target.value })}
              />
            </label>
          )}
          {["pages", "remove", "rotate", "reorder", "merge", "split", "optimize"].includes(
            plan.op,
          ) && (
            <p>
              Static pages only. Signed PDFs are blocked because editing invalidates signatures.
              Bookmarks and document metadata can be lost.
            </p>
          )}
        </>
      )}
      {!op && (
        <>
          {select("naming", "Output names", {
            suffix: "Name · processed",
            prefix: "Processed · name",
            original: "Original · number conflicts",
          })}
          <div className="row">
            Parallel jobs
            <NumberBox
              label="Parallel jobs"
              max={2}
              value={o.workers}
              change={(workers) => change({ workers })}
            />
          </div>
          {flag("cleanup", "Clear temporary inputs after queueing")}
          {flag("notify", "Completion notifications")}
        </>
      )}
      {flag("shelf", "Add outputs to File Shelf")}
    </>
  );
}
let save = Promise.resolve();
export function ToolSettings() {
  const [c, set] = useConfig();
  if (!c) return null;
  function directory() {
    const release = engine.hold();
    save = save
      .then(async () => {
        const next = await call<Config | null>({ op: "directory" });
        if (next) set(next);
      })
      .catch(failure)
      .finally(release);
  }
  return (
    <div className="tool-options">
      <div className="row">
        <span>
          Output folder<small>{c.folder ?? "Choose a default destination"}</small>
        </span>
        <button type="button" className="reset" onClick={directory}>
          Choose…
        </button>
      </div>
      <label className="row">
        Save beside original
        <input
          type="checkbox"
          checked={c.options.beside}
          onChange={(e) => {
            if (!e.target.checked && !c.folder) directory();
            else change({ beside: e.target.checked });
          }}
        />
      </label>
      <Fields o={c.options} change={change} />
      <p>
        Each job saves a new copy. Unfinished outputs are always discarded on cancellation or
        failure.
      </p>
    </div>
  );
  function change(patch: Partial<Options>) {
    if (!c) return;
    const options = { ...c.options, ...patch };
    set({ ...c, options });
    save = save
      .then(async () => {
        await call({ op: "configure", options });
      })
      .catch(failure);
  }
}
