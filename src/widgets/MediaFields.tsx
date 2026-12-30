import { useState } from "react";
import { Sheet } from "../hub/ui";
import type { Media, Plan } from "../hub/fileTools";
import { bytes } from "../hub/api";
export default function MediaFields({
  plan,
  update,
}: {
  plan: Plan;
  update: (next: Media) => void;
}) {
  const m = plan.media,
    video = plan.op === "video",
    frame = plan.op === "frame";
  function select(k: keyof Media, label: string, items: (string | number)[], names?: string[]) {
    return (
      <div className="row">
        {label}
        <select
          aria-label={label}
          value={String(m[k])}
          onChange={(e) => update({ ...m, [k]: items[e.target.selectedIndex] })}
        >
          {items.map((i, n) => (
            <option value={i} key={i}>
              {names?.[n] ?? (i || "Source")}
            </option>
          ))}
        </select>
      </div>
    );
  }
  function num(k: keyof Media, label: string, max = 86400, min = 0) {
    return (
      <label className="row">
        {label}
        <input
          type="number"
          min={min}
          max={max}
          value={Number(m[k])}
          onChange={(e) =>
            update({ ...m, [k]: Math.max(min, Math.min(max, Math.trunc(+e.target.value))) })
          }
        />
      </label>
    );
  }
  function check(k: keyof Media, label: string) {
    return (
      <label className="row">
        {label}
        <input
          type="checkbox"
          checked={!!m[k]}
          onChange={(e) => update({ ...m, [k]: e.target.checked })}
        />
      </label>
    );
  }
  const gif = video && m.format === "gif";
  return (
    <>
      {video && select("format", "Container", ["mp4", "mov", "mkv", "avi", "gif"])}
      {frame && <p>BMP still · one frame at the selected time</p>}
      {!video && !frame && select("format", "Audio format", ["m4a", "aac", "flac", "wav"])}
      {!gif &&
        !frame &&
        !["wav", "flac"].includes(m.format) &&
        select("quality", "Quality", [0, 1, 2], ["Compact", "Balanced", "High"])}
      {num("start", "Start · seconds")}
      {!frame && num("seconds", "Length · 0 to end")}
      {!video && !frame && (
        <>
          {select("rate", "Sample rate · Hz", [16000, 22050, 44100, 48000, 96000])}
          {select("channels", "Channels", [1, 2], ["Mono", "Stereo"])}
          {check("normalize", "Normalize · −16 LUFS")}
          {num("gain", "Gain · dB", 12, -30)}
          {num("fade_in", "Fade in · seconds", 600)}
          {num("fade_out", "Fade out · seconds", 600)}
          {plan.op === "joinAudio" && (
            <small>Start applies to each clip · length limits total</small>
          )}
        </>
      )}
      {(video || frame) && (
        <>
          {select("height", "Height · px", [0, 360, 480, 720, 1080, 2160])}
          {select("rotate", "Rotate clockwise", [0, 90, 180, 270])}
        </>
      )}
      {video && select("fps", "Frames per second", [0, 10, 15, 24, 25, 30, 50, 60])}
      {video && !gif && (
        <>
          {check("muted", "Remove audio")}
          {check("hardware", "Native H.264 · requires encoder")}
          {m.seconds > 0 && (
            <p>
              Target size ≈{" "}
              {bytes(m.seconds * 125 * ([900, 3000, 8000][m.quality] + (m.muted ? 0 : 128)))}
            </p>
          )}
        </>
      )}
      {check("lowPower", "Limit codecs to one thread")}
      <MediaKitHelp />
    </>
  );
}

export function MediaKitHelp({ missing = false }: { missing?: boolean }) {
  const [open, show] = useState(false);
  return (
    <div className="kit-help">
      <span className={missing ? "warning" : undefined}>
        {missing
          ? "Install the offline Media Kit."
          : "Offline Media Kit · up to 2 threads per codec"}
      </span>
      <button type="button" aria-haspopup="dialog" onClick={() => show(true)}>
        {missing ? "See installation guide" : "Kit setup"}
      </button>
      {open && (
        <Sheet placement="guide" title="Install the offline Media Kit" close={() => show(false)}>
          <ol>
            <li>
              Get a trusted Media Kit for your system. It’s supplied separately. For a source build,
              use <code>scripts/media-kit.sh</code> and take both programs from <code>kit/bin</code>
              .
            </li>
            <li>
              Have an administrator create the folder below and copy both programs into it as
              regular files.
              <strong>Windows · ffmpeg.exe and ffprobe.exe</strong>
              <code>C:\Program Files\Dynamic Notch Media\bin</code>
              <strong>macOS · ffmpeg and ffprobe</strong>
              <code>/Library/Application Support/Dynamic Notch Media/bin</code>
            </li>
            <li>
              Make sure both files can run. Reopen the clip from File Shelf and check that its
              duration appears. Run Dynamic Notch as your usual user.
            </li>
          </ol>
        </Sheet>
      )}
    </div>
  );
}
