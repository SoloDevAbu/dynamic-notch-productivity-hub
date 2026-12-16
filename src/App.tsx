import { connectUtilities } from "./utilities/api";
import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";
import { connect, native, preferencesWindow, problem } from "./engine/bridge";
import { engine, useHub } from "./engine/state";
import { init } from "./hub/api";
import { Notch } from "./Notch";
import Settings from "./settings/Settings";
const Preview = import.meta.env.MODE === "desktop" ? null : lazy(() => import("./preview/Desktop"));

export function App() {
  const [ready, setReady] = useState(!native);
  const { settings, error } = useHub();
  useEffect(() => {
    const data = init().catch(problem);
    const services = connectUtilities().catch(problem);
    const stop = () => {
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
    <div style={{ "--accent": settings.accent } as CSSProperties} className="app">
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
