import { CompactUtility } from "./utilities/Compact";
import { useLive } from "./live/api";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnimatePresence, usePresence, useReducedMotion } from "motion/react";
import {
  Timer,
  X,
  Layers,
  Activity,
  BatteryCharging,
  ArrowDownToLine,
  Info,
  Boxes,
  FolderInput,
} from "lucide-react";
import { engine, useHub } from "./engine/state";
import { syncFrame, focus, native } from "./engine/bridge";
import { Material } from "./Material";
import { Puppy } from "./Puppy";
import { afterMotion, animationHost, dimensions, outline, transition } from "./engine/animation";
import { failure, useData } from "./hub/api";
import { Panel } from "./widgets/Panel";
import { registry } from "./widgets/registry";

import { lookup, openItem } from "./personal/api";
const Personal = lazy(() => import("./personal/Compact"));
const Media = lazy(() => import("./live/Media"));
function Compact() {
  const widget = useHub((s) => s.widget),
    a = useHub((s) => s.activity),
    activities = useHub((s) => s.activities);
  const max = useLive((s) => s.prefs.indicators);
  const Icon = a
    ? a.group === "battery"
      ? BatteryCharging
      : a.group === "focus"
        ? Timer
        : a.group === "system"
          ? Activity
          : a.group === "downloads"
            ? ArrowDownToLine
            : Info
    : (registry.get(widget)?.icon ?? Boxes);
  const fallback = (
    <div className="compact">
      <Icon size={18} />
      <strong>{a?.title ?? registry.get(widget)?.name ?? "Widgets"}</strong>
      {a && ((a.group === "processing" && a.persistent) || !a.group) ? (
        <>
          <progress value={a.progress} max={100} />
          <small>{a.progress}%</small>
        </>
      ) : (
        <i />
      )}
    </div>
  );
  return (
    <div className="live-strip">
      <div className="live-item" key={a?.id}>
        {a && (a.group === "calendar" || a.group === "tasks") ? (
          <Suspense fallback={fallback}>
            <Personal />
          </Suspense>
        ) : a?.group === "media" ? (
          <Suspense fallback={fallback}>
            <Media mini title={a.title} />
          </Suspense>
        ) : !a || a.id === "timer" ? (
          <CompactUtility>{fallback}</CompactUtility>
        ) : (
          fallback
        )}
      </div>
      {a && (
        <div className="live-actions">
          {activities.length > 1 && (
            <button
              type="button"
              aria-label="Next activity"
              title={activities.map((v) => v.title).join(" · ")}
              onClick={(e) => {
                e.stopPropagation();
                engine.cycle();
              }}
            >
              {max > 1 ? (
                activities
                  .slice(0, max)
                  .map((item) => <i key={item.id} data-current={a.id === item.id} />)
              ) : (
                <Layers size={13} />
              )}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss activity"
            onClick={(e) => {
              e.stopPropagation();
              engine.dismiss();
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

// Retain the outgoing face at its own size until its fade completes.
// Its content must never intercept input while the next face is live.
function Face({ style, children }: { style: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [present, remove] = usePresence();
  useEffect(() => {
    if (!present && remove) return afterMotion(ref.current, remove);
  }, [present, remove]);
  return (
    <div ref={ref} className="face" inert={!present} style={style}>
      {children}
    </div>
  );
}

export function Notch() {
  const s = useHub((state) => state.settings);
  const mode = useHub((state) => state.mode);
  const environment = useHub((state) => state.environment);
  const phase = useHub((state) => state.phase);
  const generation = useHub((state) => state.generation);
  const activity = useHub((state) => (state.mode === "expanded" ? undefined : state.activity));
  const [width, setWidth] = useState(innerWidth);
  const reduced = Boolean(useReducedMotion()) || s.reduced;
  const d = environment?.selected;
  const target = dimensions(mode, s, d, native ? Infinity : width);
  const multiple = useHub((s) => s.mode !== "expanded" && s.activities.length > 1);
  if (activity && (mode === "activity" || mode === "compact")) {
    target.width = Math.min(
      native ? Infinity : width,
      d?.width ?? Infinity,
      Math.max(
        target.width,
        (activity.group === "tasks"
          ? 368
          : activity.group === "media" || mode === "compact"
            ? 338
            : 302) + (multiple ? 36 : 0),
      ),
    );
  }
  if (mode === "activity" || mode === "compact") {
    if (s.compactStyle === "wide") target.width = Math.min(target.width + 72, d?.width ?? width);
    if (s.compactStyle === "dense") target.height = Math.min(target.height, 42 + (d?.inset ?? 0));
  }
  const { height, width: w, borderBottomLeftRadius: radius } = target;
  const shown = mode !== "hidden";
  const expanded = mode === "expanded";
  const external = !!d?.cutout || (mode !== "idle" && mode !== "hovered");
  const timing = transition(s, reduced);
  const shell = useRef<HTMLElement>(null);
  const host = useRef<ReturnType<typeof animationHost> | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Reposition for display and offset changes even at identical dimensions.
  useLayoutEffect(() => {
    const destination = { width: w, height, radius, external };
    const fitHost = (size: typeof destination) => {
      host.current = size;
      void syncFrame({ ...size, visible: shown });
    };
    // A different activity can resize an already compact notch without
    // changing mode. Hold the larger host until that transition ends too.
    const reserved = animationHost(
      host.current,
      destination,
      native && shown && !reduced && mode !== "drop",
    );
    if (native) fitHost(reserved);
    if (reserved === destination && phase !== "transitioning") return;
    return afterMotion(shell.current, () => {
      if (reserved !== destination) fitHost(destination);
      engine.finish(generation);
    });
  }, [
    mode,
    phase,
    w,
    height,
    radius,
    external,
    shown,
    generation,
    reduced,
    d,
    s.offsetX,
    s.offsetY,
  ]);
  useEffect(() => {
    if (!expanded) focus(false);
  }, [expanded]);
  useEffect(() => {
    const resize = () => setWidth(innerWidth);
    function key(e: KeyboardEvent) {
      if (!e.defaultPrevented && e.key === "Escape") engine.send("escape");
    }
    const release = () => engine.send("unlock");
    if (!native) window.addEventListener("resize", resize);
    window.addEventListener("keydown", key);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, []);
  function activate() {
    if (!s.click || mode === "drop" || expanded) return;
    if (activity && (activity.group === "calendar" || activity.group === "tasks")) {
      const item = lookup(activity.id);
      if (item) {
        void openItem(item.id).catch(failure);
        return;
      }
      engine.select(activity.group);
    }
    if (mode === "activity" && (activity?.group === "media" || activity?.group === "downloads"))
      engine.select(activity.group);
    if (mode === "activity" && activity?.id.startsWith("files-")) {
      engine.select("tools");
      if (useHub.getState().widget === "tools") useData.setState({ showJobs: true });
    }
    if (mode === "compact" && document.querySelector(".timer-mini")) engine.select("focus");
    if (mode === "activity" && activity?.id === "timer-complete") engine.select("focus");
    engine.send("expand");
    focus(true);
  }
  if (!shown) return null;
  const x = native ? 0 : Math.max((w - width) / 2, Math.min((width - w) / 2, s.offsetX));
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: The Expand notch button supplies keyboard activation. Its click bubbles here like clicks on the shoulders.
    <section
      ref={shell}
      aria-label="Dynamic Notch"
      className="notch"
      data-material={s.material}
      data-mode={mode}
      data-compact={s.compactStyle}
      data-phase={phase}
      style={
        {
          backgroundColor: s.material === "solid" ? s.paint : "transparent",
          left: "50%",
          width: w,
          height,
          clipPath: outline(w, height, radius, external),
          "--travel": `${timing.duration}s`,
          "--curve": timing.ease,
          marginLeft: x,
          top: native ? 0 : Math.min(s.offsetY, Math.max(0, innerHeight - height)),
        } as CSSProperties
      }
      onPointerEnter={() => engine.send("enter")}
      onPointerLeave={() => engine.send("leave")}
      onPointerDown={() => {
        engine.send("lock");
        if (expanded) focus(true);
      }}
      onClick={
        s.gesture === "single"
          ? activate
          : (e) => {
              if (e.detail === 0) activate();
            }
      }
      onDoubleClick={s.gesture === "double" ? activate : undefined}
      onDragEnter={(e) => {
        e.preventDefault();
        if (!native) engine.send("drop");
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!native && mode !== "drop") engine.send("drop");
        if (e.dataTransfer)
          e.dataTransfer.dropEffect = useHub.getState().mode === "drop" ? "copy" : "none";
      }}
      onDragLeave={(e) => {
        // Swapping the idle face can fire DOM dragleave while the OS still
        // owns a live drag. Only the native surface may end that session.
        if (!native && !e.currentTarget.contains(e.relatedTarget as Node | null))
          engine.send("endDrop");
      }}
      onDrop={(e) => {
        e.preventDefault();
        // The OS delivers native paths to Rust. A browser drop can arrive before
        // React has committed dragenter, or immediately after a child dragleave.
        if (import.meta.env.MODE !== "desktop" && e.dataTransfer?.files?.length) {
          engine.send("drop");
          if (useHub.getState().mode !== "drop") return;
          const files = Array.from(e.dataTransfer.files);
          engine.send("acceptDrop");
          void import("./preview/mock").then((m) => m.drop(files)).catch(failure);
        } else if (!native) engine.send("endDrop");
      }}
    >
      {s.material !== "solid" && (
        <Material width={w} height={height} radius={radius} external={external} />
      )}
      <div className="notch-clip">
        {!(expanded || mode === "drop") && (
          <button type="button" className="hit" aria-label="Expand notch" disabled={!s.click} />
        )}
        {/* Drops replace the panel synchronously so a departing panel cannot consume a second drop or announce a stale result. */}
        <AnimatePresence key={mode === "drop" ? "drop" : "surface"} initial={false}>
          <Face
            key={mode === "activity" ? "compact" : mode === "hovered" ? "idle" : mode}
            // Keep the contents at their final geometry while the outer shell
            // reveals them. An exiting layer retains its own dimensions too.
            style={{
              paddingTop: d?.inset ?? 0,
              width: w,
              height,
              left: "50%",
              marginLeft: -w / 2,
              containerType: "size",
            }}
          >
            {expanded ? (
              <Panel reduced={reduced} />
            ) : mode === "drop" ? (
              <div className="drop">
                <FolderInput size={36} />
                <strong>Add to File Shelf</strong>
                <small>Originals stay where they are</small>
              </div>
            ) : mode === "compact" || mode === "activity" ? (
              <Compact />
            ) : (
              <Puppy alert={mode === "hovered"} reduced={reduced} />
            )}
          </Face>
        </AnimatePresence>
      </div>
    </section>
  );
}
