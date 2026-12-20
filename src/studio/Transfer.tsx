import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { native } from "../engine/bridge";
import { engine, useHub } from "../engine/state";
import { validate, type Settings } from "../settings/model";
import { current } from "./model";
import { capture, profiles } from "./profiles";
import { type Section, type Portable, sections, merge, pack, parse } from "./portable";
import { call } from "../hub/fileTools";
import "./studio.css";
async function apply(changes?: Partial<Settings>) {
  if (native) {
    const saved = await invoke<Settings>("transfer_settings", { changes: changes ?? null });
    engine.configure(validate(saved));
    return;
  }
  const old = useHub.getState().settings;
  if (changes) localStorage.setItem("pre-import", JSON.stringify(old));
  const raw = changes
    ? { ...old, ...changes }
    : JSON.parse(localStorage.getItem("pre-import") || "null");
  if (!raw) throw Error("No backup");
  const next = validate(raw);
  localStorage.setItem("notch-preview", JSON.stringify(next));
  engine.configure(next);
}
export default function Transfer() {
  const [selected, set] = useState<Section[]>([...sections]),
    [preview, show] = useState<Portable>(),
    [replace, prefer] = useState(false),
    [message, tell] = useState("");
  const selection = useRef(0);
  const [saving, setSaving] = useState(false);
  async function write() {
    try {
      const s = current(),
        id = s.active ?? "Personal";
      const profile = capture(id, profiles(s).find((v) => v.id === id)?.name ?? id);
      const body = JSON.stringify(pack(s, profile, selected));
      parse(body);
      if (native) {
        if (!(await call<boolean>({ op: "exportSettings", body }))) return;
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([body], { type: "application/json" }));
        a.download = "Dynamic Notch.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      tell("Configuration exported");
    } catch {
      tell("Could not export. Check size and destination.");
    }
  }
  async function install(data?: Portable) {
    if (saving) return;
    setSaving(true);
    selection.current++;
    try {
      await apply(data ? merge(data, current(), useHub.getState().settings, replace) : undefined);
      show(undefined);
      tell(data ? "Imported · previous settings backed up" : "Backup restored");
    } catch {
      tell("Could not apply. Check hidden integrations, compatibility, capacity or backup.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="studio">
      <strong>Portable settings · v2</strong>
      <div className="studio-line">
        {sections.map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={selected.includes(k)}
              onChange={() =>
                set(selected.includes(k) ? selected.filter((v) => v !== k) : [...selected, k])
              }
            />
            {k}
          </label>
        ))}
      </div>
      <small>
        Includes names and widget text. Check for private labels. Excludes notes, clipboard, tasks,
        permissions and keys. Workflows with app targets are omitted. Note and reminder titles are
        reset.
      </small>
      <button type="button" disabled={!selected.length} onClick={write}>
        Export selection
      </button>
      <strong>Preview a file</strong>
      <input
        disabled={saving}
        aria-label="Import settings"
        type="file"
        accept=".json"
        onChange={async (e) => {
          const ticket = ++selection.current;
          const f = e.target.files?.[0];
          e.target.value = "";
          show(undefined);
          tell("");
          prefer(false);
          if (f)
            try {
              if (f.size > 200000) throw Error();
              const text = await f.text();
              if (ticket === selection.current) show(parse(text));
            } catch {
              if (ticket === selection.current) tell("Invalid configuration · no changes");
            }
        }}
      />
      {preview && (
        <>
          <div className="studio-line">
            <span>
              {Object.keys(preview)
                .filter((k) => k !== "version")
                .join(" · ")}
              <small>
                {preview.profiles?.length ?? 0} profiles · {preview.workflows?.length ?? 0}{" "}
                workflows · {preview.extensions?.length ?? 0} disabled widgets
              </small>
            </span>
            <select
              aria-label="Matching IDs"
              value={String(replace)}
              onChange={(e) => prefer(e.target.value === "true")}
            >
              <option value="false">Keep existing IDs</option>
              <option value="true">Replace matching IDs</option>
            </select>
          </div>
          <small>
            Included application, style, widget and action settings replace current choices. Imports
            keep the running profile. New widgets require approval.
          </small>
          <details>
            <summary>Review values</summary>
            <pre>{JSON.stringify(preview, null, 2)}</pre>
          </details>
          <button
            type="button"
            disabled={saving}
            className="primary"
            onClick={() => install(preview)}
          >
            Back up & apply
          </button>
        </>
      )}
      <button type="button" disabled={saving} onClick={() => install()}>
        Restore pre-import settings
      </button>
      <span role="status">{saving ? "Saving settings…" : message}</span>
    </div>
  );
}
