import { connectPersonal } from "./personal/api";
import { connectLive } from "./live/api";
import { connectUtilities } from "./utilities/api";
import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";
import { connect, native, preferencesWindow, problem } from "./engine/bridge";
import { change } from "./engine/bridge";
import { engine, useHub } from "./engine/state";
import { init } from "./hub/api";
import { Notch } from "./Notch";
const Settings = lazy(() => import("./settings/Settings"));
const Preview = import.meta.env.MODE === "desktop" ? null : lazy(() => import("./preview/Desktop"));

function contrast(color: string) {
  const value = Number.parseInt(color.slice(1), 16);
  return 0.2126 * (value >> 16) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255) < 150
    ? `color-mix(in srgb,${color} 30%,white)`
    : color;
}
export function App() {
  const [ready, setReady] = useState(!native);
  const display = useHub((s) => s.environment?.selected.id);
  useEffect(() => {
    if (!display || preferencesWindow || !useHub.getState().settings.studio) return;
    let here = true;
    void Promise.all([import("./studio/model"), import("./studio/Look")]).then(([m, l]) => {
      const saved = m.current().screens?.[display];
      if (here && saved) change(l.geometry(saved as import("./settings/model").Settings));
    });
    return () => {
      here = false;
    };
  }, [display]);
  const reduced = useHub((s) => s.settings.reduced);
  const accent = useHub((s) => s.settings.accent),
    error = useHub((s) => s.error);
  useEffect(() => {
    const personal = connectPersonal().catch(problem);
    const live = connectLive().catch(problem);
    const data = init().catch(problem);
    const services = connectUtilities().catch(problem);
    const stop = () => {
      void personal.then((off) => off?.());
      void live.then((off) => off?.());
      void data.then((off) => off?.());
      void services.then((off) => off?.());
    };
    if (!native) return stop;
    let closed = false;
    let cleanup: (() => void) | undefined;
    connect()
      .then((off) => {
        if (closed) off();
        else {
          cleanup = off;
          setReady(true);
        }
      })
      .catch(problem);
    return () => {
      stop();
      closed = true;
      cleanup?.();
      engine.dispose();
    };
  }, []);
  return (
    <div
      style={{ "--accent": contrast(accent) } as CSSProperties}
      className="app"
      data-reduced={reduced}
    >
      {ready && (
        <Suspense fallback={null}>
          {Preview ? <Preview /> : preferencesWindow ? <Settings /> : <Notch />}
        </Suspense>
      )}
      {error && (preferencesWindow || !native) && (
        <button type="button" className="error" onClick={() => useHub.setState({ error: "" })}>
          {error} ×
        </button>
      )}
    </div>
  );
}
