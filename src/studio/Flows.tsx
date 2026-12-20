import { useState, useEffect } from "react";
import { engine, useHub } from "../engine/state";
import { failure } from "../hub/api";
import { subscribeCatalog, useUtils } from "../utilities/api";
import {
  type Flow,
  type Step,
  steps,
  templates,
  input,
  validFlow,
  step,
  useStudio,
  saveStudio,
  choices,
  bind,
} from "./model";
import { arm, cancel, execute, useRun, history } from "./runner";
import "./studio.css";
export function Key({ id }: { id: string }) {
  const keys = useHub((s) => s.settings.bindings);
  return (
    <select
      aria-label="Global key"
      value={keys[id] || 0}
      onChange={(e) => bind(id, +e.target.value)}
    >
      <option value={0}>No shortcut</option>
      {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
        <option key={n} value={n} disabled={Object.values(keys).includes(n) && keys[id] !== n}>
          Ctrl/⌘ + Alt + Shift + {n}
        </option>
      ))}
    </select>
  );
}
function Param({ s, update }: { s: Step; update: (v: string) => void }) {
  const catalog = useUtils((v) => v.catalog);
  useEffect(() => (s.op === "launch" ? subscribeCatalog() : undefined), [s.op]);
  const list = choices[s.op];
  if (list)
    return (
      <select aria-label="Parameter" value={s.value} onChange={(e) => update(e.target.value)}>
        {list.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    );
  if (s.op === "launch")
    return (
      <select aria-label="Launcher item" value={s.value} onChange={(e) => update(e.target.value)}>
        <option value="">Choose favourite</option>
        {catalog
          .filter((c) => c.position !== null || c.custom)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
      </select>
    );
  if (s.op === "note" || s.op === "reminder")
    return (
      <input
        aria-label="Title"
        value={s.value}
        maxLength={120}
        onChange={(e) => update(e.target.value)}
      />
    );
  return null;
}
export default function Flows() {
  const { flows } = useStudio(),
    [f, set] = useState<Flow | null>(null);
  const keys = useHub((s) => s.settings.bindings);
  function write(flow: Flow, remove = false) {
    try {
      const rest = flows.filter((v) => v.id !== flow.id),
        bindings = { ...keys };
      if (remove) delete bindings[`flow:${flow.id}`];
      saveStudio({ flows: remove ? rest : [flow, ...rest] }, { bindings });
      set(null);
    } catch (e) {
      failure(e);
    }
  }
  function duplicate(v?: Flow) {
    set({
      id: crypto.randomUUID(),
      name: v ? `${v.name} copy` : "New workflow",
      steps: v?.steps ?? [step("note")],
    });
  }
  if (!f)
    return (
      <div className="studio">
        <div className="studio-line">
          <strong>Run from Quick Actions</strong>
          <button type="button" className="primary" onClick={() => duplicate()}>
            New workflow
          </button>
        </div>
        {[...flows, ...templates].map((v) => (
          <div key={v.id} className="studio-line">
            <span>
              <strong>{v.name}</strong>
              <small>{v.steps.map((s) => steps[s.op]).join(" → ")}</small>
            </span>
            {flows.includes(v) && (
              <button type="button" onClick={() => set(v)}>
                Edit
              </button>
            )}
            <button type="button" onClick={() => duplicate(v)}>
              Duplicate
            </button>
          </div>
        ))}
        <h3>Recent runs</h3>
        {history().map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical history entries have no mutable state
          <small key={line + i}>{line}</small>
        ))}
      </div>
    );
  function replace(i: number, s?: Step, move = 0) {
    if (!f) return;
    const next = f.steps.slice();
    next.splice(i, 1);
    if (s) next.splice(i + move, 0, s);
    set({ ...f, steps: next });
  }
  return (
    <div className="studio">
      <div className="studio-line">
        <input
          aria-label="Workflow name"
          value={f.name}
          maxLength={60}
          onChange={(e) => set({ ...f, name: e.target.value })}
        />
        {flows.some((v) => v.id === f.id) && <Key id={`flow:${f.id}`} />}
      </div>
      {f.steps.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: steps are controlled and deliberately keyed by slot
        <div key={s.op + i} className="studio-line">
          <b>{i + 1}</b>
          <select
            aria-label={`Step ${i + 1}`}
            value={s.op}
            onChange={(e) => replace(i, step(e.target.value as Step["op"]))}
          >
            {Object.entries(steps).map(([k, title]) => (
              <option key={k} value={k}>
                {title}
              </option>
            ))}
          </select>
          <Param s={s} update={(value) => replace(i, { ...s, value })} />
          <button
            type="button"
            aria-label="Move earlier"
            disabled={!i}
            onClick={() => replace(i, s, -1)}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Move later"
            disabled={i === f.steps.length - 1}
            onClick={() => replace(i, s, 1)}
          >
            ↓
          </button>
          <button type="button" aria-label="Remove step" onClick={() => replace(i)}>
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={f.steps.length >= 12}
        onClick={() => replace(f.steps.length, step("note"))}
      >
        ＋ Add step
      </button>
      <p>
        {validFlow(f)
          ? "Each file step saves a new output beside its input. Assign shortcuts after saving."
          : "Check the name, parameters and step order. File actions must accept the previous output."}
      </p>
      <div className="studio-line">
        <button type="button" onClick={() => set(null)}>
          Back
        </button>
        {flows.some((v) => v.id === f.id) && (
          <button type="button" onClick={() => write(f, true)}>
            Delete workflow
          </button>
        )}
        <button type="button" className="primary" disabled={!validFlow(f)} onClick={() => write(f)}>
          Save workflow
        </button>
      </div>
    </div>
  );
}
export function FlowPanel() {
  const { flows } = useStudio();
  const { busy, armed, message, pending } = useRun();
  useEffect(() => {
    if (pending) return engine.hold();
  }, [pending]);
  if (pending)
    return (
      <div className="studio">
        <strong>Run {pending.name}?</strong>
        <p>{pending.steps.map((s) => steps[s.op]).join(" → ")}</p>
        <small>Completed steps stay in effect if a later step fails.</small>
        <div className="studio-line">
          <button type="button" onClick={cancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void execute(pending, undefined, true)}
          >
            Confirm run
          </button>
        </div>
      </div>
    );
  return (
    <div className="results studio">
      {message && (
        <div className="studio-line" role="status">
          <span>{message}</span>
          {(busy || armed) && (
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          )}
        </div>
      )}
      {[...flows, ...templates].map((v) => (
        <div className="studio-line" key={v.id}>
          <span>
            <strong>{v.name}</strong>
            <small>{v.steps.map((s) => steps[s.op]).join(" → ")}</small>
          </span>
          {input(v.steps[0].op) && (
            <button type="button" disabled={busy} onClick={() => arm(v)}>
              Drop to run
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            aria-label={`Run ${v.name}`}
            onClick={() => void execute(v)}
          >
            Run
          </button>
        </div>
      ))}
    </div>
  );
}
