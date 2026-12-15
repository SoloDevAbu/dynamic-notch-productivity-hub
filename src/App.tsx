import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";
import { connect, native, preferencesWindow, problem } from "./engine/bridge";
import { engine, useHub } from "./engine/state";
import { Notch } from "./Notch";
import Settings from "./settings/Settings";
const Preview = import.meta.env.MODE === "desktop" ? null : lazy(() => import("./preview/Desktop"));

export function App() {
  const [ready, setReady] = useState(!native);
  const { settings, error } = useHub();
  useEffect(() => {
    if (!native) return;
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
