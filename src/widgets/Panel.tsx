import { Suspense, useEffect, useRef } from "react";
import { ChevronUp, Pin, Settings2, Boxes } from "lucide-react";
import * as motion from "motion/react-m";
import { AnimatePresence } from "motion/react";
import "../hub/hub.css";
import { registry } from "./registry";
import { change, openSettings } from "../engine/bridge";
import { engine, useHub } from "../engine/state";
import { visible } from "../settings/model";

export function Panel({ reduced }: { reduced: boolean }) {
  const s = useHub((state) => state.settings);
  const activity = useHub((state) => state.activity);
  const id = useHub((state) => state.widget);
  const release = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => release.current?.(), []);
  const w = registry.get(id);
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return w?.activate?.(engine.present);
  }, [w]);
  const Icon = w?.icon ?? Boxes;
  return (
    <section className="panel" aria-label="Widgets">
      <header>
        <Icon className="accent" size={20} />
        <h1>{w?.name ?? "Widgets"}</h1>
        {activity ? (
          <span role="status" className="notice">
            {activity.title}
          </span>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          title="Pin expanded"
          aria-label="Pin expanded"
          aria-pressed={s.pinned}
          onClick={() => change({ pinned: !s.pinned })}
        >
          <Pin />
        </button>
        <button
          type="button"
          title="Open settings"
          aria-label="Open settings"
          onClick={openSettings}
        >
          <Settings2 />
        </button>
        <button
          type="button"
          title="Collapse"
          aria-label="Collapse"
          onClick={() => engine.send("escape")}
        >
          <ChevronUp />
        </button>
      </header>
      <div
        className="content"
        onFocusCapture={(e) => {
          if (e.target.matches("input,textarea,select")) release.current ??= engine.hold();
        }}
        onBlurCapture={() => {
          release.current?.();
          release.current = undefined;
        }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={id}
            className="widget"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.14 }}
          >
            {w ? (
              <Suspense
                fallback={
                  <span role="status" className="notice">
                    Loading…
                  </span>
                }
              >
                <w.Expanded />
              </Suspense>
            ) : (
              <button type="button" onClick={openSettings}>
                Choose widgets in settings
              </button>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <nav
        aria-label="Widget navigation"
        ref={strip}
        onWheel={(e) => {
          if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        {visible(s).map((key) => {
          const item = registry.get(key);
          return (
            item && (
              <button
                type="button"
                key={key}
                title={
                  s.widgetSettings[key]?.showDescription === false ? item.name : item.description
                }
                aria-label={item.name}
                aria-pressed={key === id}
                onClick={() => engine.select(key)}
              >
                <item.icon />
              </button>
            )
          );
        })}
      </nav>
    </section>
  );
}
