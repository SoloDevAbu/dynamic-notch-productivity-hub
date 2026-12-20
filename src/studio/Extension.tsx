import { Component, useEffect, useState, type ReactNode } from "react";
import { useHub } from "../engine/state";
import { run } from "../personal/run";
import { useUtils } from "../utilities/api";
import { names, reading } from "../utilities/metrics";
import { extensions, type Manifest } from "./packages";
import "./studio.css";
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p>Widget unavailable. Disable it in Settings.</p>
    ) : (
      this.props.children
    );
  }
}
function Layout({ m }: { m: Manifest }) {
  const metric = useUtils((s) => (m.kind === "system" ? s.history.at(-1) : undefined));
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (m.permission !== "time" && m.kind !== "quotes") return;
    const t = setTimeout(() => tick(Date.now()), 60000 - (now % 60000));
    return () => clearTimeout(t);
  }, [now, m]);
  const date = new Date(now);
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  if (m.kind === "quotes")
    return (
      <div className="nothing">
        <strong>{m.items[day % m.items.length]}</strong>
      </div>
    );
  return (
    <div className="studio results">
      {m.items.map((v) => (
        <div key={v} className="studio-line">
          {m.kind === "shortcuts" ? (
            <button type="button" onClick={() => run(v)}>
              Open {v}
            </button>
          ) : (
            <>
              <span>{m.kind === "system" ? names[v] : v.replaceAll("_", " ")}</span>
              <strong>
                {m.kind === "system"
                  ? reading(metric, v)
                  : m.kind === "clock"
                    ? date.toLocaleTimeString("en", {
                        timeZone: v,
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : `${Date.parse(v) / 86400000 - day} days`}
              </strong>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
export default function Extension({ id }: { id: string }) {
  const m = useHub((s) => extensions(s.settings.studio).get(id));
  if (!m) return null;
  return (
    <Boundary key={JSON.stringify(m)}>
      <Layout m={m} />
    </Boundary>
  );
}
