import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronUp, Pin, Settings2, Boxes } from "lucide-react";
import { afterMotion } from "../engine/animation";
import "../hub/hub.css";
import { extensions } from "../studio/packages";
import { resolveWidget } from "./registry";
import { change, openSettings } from "../engine/bridge";
import { engine, useHub } from "../engine/state";
import { visible } from "../settings/model";

function WidgetLayer({ onExit, children }: { onExit?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (onExit) return afterMotion(ref.current, onExit);
  }, [onExit]);
  return (
    <div className="widget" ref={ref} inert={!!onExit}>
      {children}
    </div>
  );
}

// A burst of switches must never stack every previous panel. Keep the outgoing
// instance just for its fade. Keying both slots preserves an interrupted return.
function Widgets({ id, reduced }: { id: string; reduced: boolean }) {
  const raw = useHub((v) => v.settings.studio);
  const [layers, setLayers] = useState([id]);
  const current = layers[layers.length - 1];
  if (current !== id) {
    setLayers(reduced ? [id] : [current, id]);
    return null;
  }
  return layers.map((key) => {
    const w = resolveWidget(key, raw);
    const exiting = key !== id;
    return (
      <WidgetLayer
        key={key}
        onExit={
          exiting
            ? () =>
                setLayers((active) =>
                  active.length > 1 && active[0] === key ? [active[1]] : active,
                )
            : undefined
        }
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
      </WidgetLayer>
    );
  });
}

export function Panel({ reduced }: { reduced: boolean }) {
  const s = useHub((state) => state.settings);
  const notice = useHub(({ activity }) => (activity?.persistent ? undefined : activity?.title));
  const id = useHub((state) => state.widget);
  const release = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => release.current?.(), []);
  const w = resolveWidget(id, s.studio);
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return w?.activate?.(engine.present);
  }, [w]);
  const Icon = w?.icon ?? Boxes;
  return (
    <section className="panel" data-nav={s.navigation} aria-label="Widgets">
      <header>
        <Icon className="accent" size={20} />
        <h1>{w?.name ?? "Widgets"}</h1>
        {notice ? (
          <span role="status" className="notice">
            {notice}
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
        <Widgets id={id} reduced={reduced} />
      </div>
      <nav
        aria-label="Widget navigation"
        ref={strip}
        onWheel={(e) => {
          if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        {[...visible(s), ...extensions(s.studio).keys()].map((key) => {
          const item = resolveWidget(key, s.studio);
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
                {s.widgetSettings[key]?.glyph ?? <item.icon />}
                {s.navigation === "labels" && <span>{item.name}</span>}
              </button>
            )
          );
        })}
      </nav>
    </section>
  );
}
