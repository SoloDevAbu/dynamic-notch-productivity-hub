import { CompactUtility } from "./utilities/Compact";
import { useEffect, useState } from "react";
import * as motion from "motion/react-m";
import { AnimatePresence, useReducedMotion } from "motion/react";
import {
  Timer,
  Activity,
  BatteryCharging,
  ArrowDownToLine,
  Info,
  Boxes,
  FolderInput,
} from "lucide-react";
import { engine, useHub } from "./engine/state";
import { syncFrame, focus, native } from "./engine/bridge";
import { dimensions, transition } from "./engine/animation";
import { failure, useData } from "./hub/api";
import { Panel } from "./widgets/Panel";
import { registry } from "./widgets/registry";

function Compact() {
  const widget = useHub((state) => state.widget);
  const mode = useHub((state) => state.mode);
  const activity = useHub((state) => state.activity);
  const w = registry.get(widget);
  const active = mode === "activity" && activity;
  const notice =
    active &&
    ["charging", "battery", "memory", "cpu", "disk", "timer-complete"].includes(active.id);
  const Icon = active
    ? active.id === "operation"
      ? Info
      : notice
        ? active.id === "timer-complete"
          ? Timer
          : active.id === "charging"
            ? BatteryCharging
            : Activity
        : ArrowDownToLine
    : (w?.icon ?? Boxes);
  return (
    <div className="compact">
      <Icon size={18} />
      <strong>{active ? active.title : (w?.name ?? "Widgets")}</strong>
      {notice || (active && active.id === "operation") ? (
        <i />
      ) : active ? (
        <>
          <progress value={active.progress} max={100} />
          <small>{active.progress}%</small>
        </>
      ) : (
        <i />
      )}
    </div>
  );
}

export function Notch() {
  const s = useHub((state) => state.settings);
  const mode = useHub((state) => state.mode);
  const environment = useHub((state) => state.environment);
  const phase = useHub((state) => state.phase);
  const generation = useHub((state) => state.generation);
  const activity = useHub((state) => state.activity);
  const [width, setWidth] = useState(innerWidth);
  const reduced = Boolean(useReducedMotion()) || s.reduced;
  const d = environment?.selected;
  const target = dimensions(mode, s, d, native ? Infinity : width);
  const { height, width: w, borderBottomLeftRadius: radius } = target;
  const shown = mode !== "hidden";
  const expanded = mode === "expanded";
  // biome-ignore lint/correctness/useExhaustiveDependencies: display and offset changes require native repositioning even at identical dimensions.
  useEffect(() => {
    if (!native) {
      if (!shown || reduced) engine.finish(generation);
      return;
    }
    if (phase !== "transitioning" || !shown || reduced)
      void syncFrame({ width: w, height, radius, visible: shown });
    if (!shown || reduced) engine.finish(generation);
  }, [phase, w, height, radius, shown, generation, reduced, d, s.offsetX, s.offsetY]);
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
    <motion.div
      className="notch"
      data-mode={mode}
      data-phase={phase}
      style={{
        left: "50%",
        x: "-50%",
        marginLeft: x,
        top: native ? 0 : Math.min(s.offsetY, Math.max(0, innerHeight - height)),
      }}
      initial={false}
      animate={target}
      transition={transition(s, reduced)}
      onUpdate={(frame) => {
        if (
          native &&
          useHub.getState().mode !== "hidden" &&
          typeof frame.width === "number" &&
          typeof frame.height === "number"
        ) {
          void syncFrame({
            width: frame.width,
            height: frame.height,
            radius: Number(frame.borderBottomLeftRadius ?? radius),
            visible: true,
          });
        }
      }}
      onAnimationComplete={() => engine.finish(generation)}
      onPointerEnter={() => engine.send("enter")}
      onPointerLeave={() => engine.send("leave")}
      onPointerDown={() => {
        engine.send("lock");
        if (expanded) focus(true);
      }}
      onClick={activate}
      onDragEnter={(e) => {
        e.preventDefault();
        engine.send("drop");
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) engine.send("endDrop");
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (
          import.meta.env.MODE !== "desktop" &&
          mode === "drop" &&
          e.dataTransfer?.files?.length
        ) {
          const files = Array.from(e.dataTransfer.files);
          void import("./preview/mock").then((m) => m.drop(files)).catch(failure);
        }
        engine.send("endDrop");
      }}
    >
      {!(expanded || mode === "drop") && (
        <button type="button" className="hit" aria-label="Expand notch" disabled={!s.click} />
      )}
      <AnimatePresence initial={false}>
        <motion.div
          className="face"
          key={mode === "activity" ? "compact" : mode}
          style={{ paddingTop: d?.inset ?? 0 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: reduced ? 0 : 0.12 }}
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
            mode === "compact" ? (
              <CompactUtility>
                <Compact />
              </CompactUtility>
            ) : (
              <Compact />
            )
          ) : (
            <div className="idle">
              <span />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
