import { useEffect, useState, type CSSProperties } from "react";
import {
  Music2,
  Pause,
  Play,
  SkipForward,
  SkipBack,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  ArrowUpRight,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { useLive, configure, send, select, control, position, artwork, type Session } from "./api";
import "./live.css";

const clock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
function usePicture(s: Session) {
  const key = useLive((state) => state.prefs.art && s.art);
  const [picture, set] = useState<{
    url: string;
    accent: string;
    key: string;
    previous?: string;
  }>();
  useEffect(() => {
    if (!key) {
      set(undefined);
      return;
    }
    let alive = true;
    void artwork(key).then((v) => {
      if (alive) set((old) => (v ? { ...v, key, previous: old?.url } : undefined));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return key ? picture : undefined;
}
function Timeline({ s, mini = false }: { s: Session; mini?: boolean }) {
  const [, tick] = useState(0);
  const [draft, set] = useState<number>();
  const length = s.duration ?? 0;
  useEffect(() => {
    if (!s.playing || !length) return;
    const timer = setInterval(() => tick((i) => i + 1), 1000);
    return () => clearInterval(timer);
  }, [s.playing, length]);
  if (!length) return null;
  const time = draft ?? position(s, Date.now());
  const bar = (
    <span className="track-line">
      <span style={{ transform: `scaleX(${time / length})` }} />
    </span>
  );
  if (mini) return bar;
  const seek = s.controls.includes("seek");
  const commit = () => {
    if (draft !== undefined) void control(s, "seek", draft);
    set(undefined);
  };
  return (
    <div className="timeline">
      <span>{clock(time)}</span>
      {seek ? (
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={length}
          value={time}
          onChange={(e) => set(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onPointerCancel={() => set(undefined)}
          onBlur={commit}
        />
      ) : (
        bar
      )}
      <span title={`Duration ${clock(length)}`}>−{clock(length - time)}</span>
    </div>
  );
}
function Volume({ s }: { s: Session }) {
  const [draft, set] = useState<number>();
  const commit = () => {
    if (draft !== undefined) void control(s, "volume", draft);
    set(undefined);
  };
  return (
    <input
      aria-label="Volume"
      type="range"
      value={draft ?? s.volume ?? 0}
      onChange={(e) => set(Number(e.target.value))}
      onPointerCancel={() => set(undefined)}
      onKeyUp={commit}
      onBlur={commit}
      onPointerUp={commit}
    />
  );
}
function Player({ s, mini = false, title }: { s: Session; mini?: boolean; title?: string }) {
  const media = useLive((row) => row.media),
    p = useLive((row) => row.prefs),
    selected = useLive((row) => row.selected);
  const picture = usePicture(s);
  const supports = (key: string) => s.controls.includes(key);
  const style = { "--tint": (p.colors && picture?.accent) || "var(--accent)" } as CSSProperties;
  const cover = (
    <div className="sleeve">
      {picture?.previous && p.animate && <img alt="" src={picture.previous} />}
      {picture ? <img key={picture.key} alt="Album cover" src={picture.url} /> : <Music2 />}
    </div>
  );
  const label = s.playing ? "Pause" : "Play";
  const toggle = supports(label.toLowerCase()) && (
    <button
      type="button"
      className="toggle-player"
      aria-label={`${label} media`}
      onClick={(e) => {
        e.stopPropagation();
        void control(s, label.toLowerCase());
      }}
    >
      {s.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
    </button>
  );
  if (mini)
    return (
      <div className="compact song" style={style} data-animate={p.animate}>
        {p.art && cover}
        <div className="song-title">
          <strong>{p.labels ? title || s.title || s.source : s.source}</strong>
          {p.progress && <Timeline s={s} mini />}
        </div>
        {p.indicator && (
          <span className="pulse" data-playing={s.playing}>
            <b />
            <b />
            <b />
          </span>
        )}
        {toggle}
      </div>
    );
  const labels = s.title || "Unknown track";
  const seek = supports("seek") && p.progress;
  return (
    <div className="player" style={style} data-animate={p.animate}>
      <div className="record">
        {p.art && cover}
        <div className="liner">
          <div className="source">
            <select
              aria-label="Media source"
              value={selected}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Auto · {s.source}</option>
              {media?.sessions.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.source} · {row.title || "Untitled"}
                </option>
              ))}
            </select>
            {supports("open") && (
              <button type="button" aria-label="Open player" onClick={() => control(s, "open")}>
                <ArrowUpRight />
              </button>
            )}
          </div>
          <h2 title={labels}>{labels}</h2>
          <p>{[s.artist, s.album].filter(Boolean).join(" · ") || s.source}</p>
          <div className="sound">
            <span>
              {s.playing ? "Playing" : s.status === "stopped" ? "Stopped" : "Paused"}
              {s.duration ? ` · ${clock(s.duration)}` : ""}
            </span>
            {supports("volume") && (
              <>
                <Volume2 size={14} />
                <Volume key={s.id} s={s} />
              </>
            )}
          </div>
        </div>
      </div>
      {p.progress && <Timeline key={s.id} s={s} />}
      <div className="transport">
        {supports("shuffle") && (
          <button
            type="button"
            aria-label="Shuffle"
            aria-pressed={Boolean(s.shuffle)}
            onClick={() => control(s, "shuffle", Number(!s.shuffle))}
          >
            <Shuffle />
          </button>
        )}
        {seek && (
          <button
            type="button"
            aria-label="Back 10 seconds"
            onClick={() => control(s, "seek", Math.max(0, position(s, Date.now()) - 10000))}
          >
            <RotateCcw />
          </button>
        )}
        {supports("previous") && (
          <button type="button" aria-label="Previous track" onClick={() => control(s, "previous")}>
            <SkipBack fill="currentColor" />
          </button>
        )}
        {toggle}
        {supports("next") && (
          <button type="button" aria-label="Next track" onClick={() => control(s, "next")}>
            <SkipForward fill="currentColor" />
          </button>
        )}
        {seek && (
          <button
            type="button"
            aria-label="Forward 10 seconds"
            onClick={() =>
              control(s, "seek", Math.min(s.duration ?? 0, position(s, Date.now()) + 10000))
            }
          >
            <RotateCw />
          </button>
        )}
        {supports("repeat") && (
          <button
            type="button"
            aria-label="Repeat"
            aria-pressed={Boolean(s.repeat)}
            onClick={() =>
              control(
                s,
                "repeat",
                s.source === "Spotify" ? (s.repeat ? 0 : 2) : ((s.repeat ?? 0) + 1) % 3,
              )
            }
          >
            {s.repeat === 1 ? <Repeat1 /> : <Repeat />}
          </button>
        )}
      </div>
    </div>
  );
}
export default function Media({ mini = false, title }: { mini?: boolean; title?: string }) {
  const media = useLive((row) => row.media),
    prefs = useLive((row) => row.prefs),
    current = useLive((row) => row.current);
  if (mini) return current ? <Player s={current} mini title={title} /> : null;
  return (
    <div className="hub live">
      {current ? (
        <Player s={current} />
      ) : (
        <div className="quiet">
          <Music2 />
          <strong>{prefs.media ? "No active player" : "Connect local players"}</strong>
          {prefs.media
            ? "Start a supported player to see its controls."
            : "Use Windows media sessions or allow Automation on Mac."}
          {!prefs.media && (
            <button type="button" onClick={() => configure({ media: true })}>
              Enable media
            </button>
          )}
        </div>
      )}
      {media?.message && (
        <div className="foot">
          {media.message}
          <button type="button" onClick={() => send({ op: "retry" })}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
