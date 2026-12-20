import { useState } from "react";
import { validatePackage, install, type Manifest } from "./packages";
import { useStudio, saveStudio } from "./model";
import "./studio.css";
const samples = Object.values(
  import.meta.glob<Manifest>("../../examples/widgets/*.json", { import: "default", eager: true }),
);
export default function Extensions() {
  const { addons = [] } = useStudio();
  const [message, tell] = useState(""),
    [draft, set] = useState<Manifest>();
  function add(m: Manifest) {
    try {
      saveStudio({ addons: install(addons, m) });
      tell("Installed disabled · review access below");
    } catch (e) {
      tell(String(e));
    }
  }
  function save() {
    if (!draft) return;
    try {
      validatePackage(draft);
      saveStudio({
        addons: addons.map((v) => (v.manifest.id === draft.id ? { ...v, manifest: draft } : v)),
      });
      set(undefined);
      tell("Saved");
    } catch (e) {
      tell(String(e));
    }
  }
  return (
    <div className="studio">
      <strong>Local JSON widget · v1</strong>
      <input
        type="file"
        aria-label="Install widget"
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            if (f.size > 16384) throw Error("16 KiB maximum");
            add(validatePackage(JSON.parse(await f.text())));
          } catch {
            tell("Invalid widget · check size, fields and version");
          }
        }}
      />
      <p>Built-in examples</p>
      <div className="studio-line">
        {samples.map((m) => (
          <button type="button" key={m.id} onClick={() => add(m)}>
            {m.name}
          </button>
        ))}
      </div>
      <small role="status">{message}</small>
      {addons.map(({ manifest: m, enabled }, i) => (
        <div key={m.id} className="studio-line">
          <span>
            <strong>{m.name}</strong>
            <small>
              {m.kind} · requires {m.permission}
            </small>
          </span>
          <button type="button" onClick={() => set(m)}>
            Edit
          </button>
          <button
            type="button"
            onClick={() =>
              saveStudio({
                addons: addons.map((v, j) => (i === j ? { ...v, enabled: !enabled } : v)),
              })
            }
          >
            {enabled ? "Disable" : `Allow ${m.permission}`}
          </button>
          <button
            type="button"
            onClick={() => {
              set(undefined);
              saveStudio({ addons: addons.filter((v) => v.manifest.id !== m.id) });
            }}
          >
            Remove
          </button>
        </div>
      ))}
      {draft && (
        <>
          <input
            aria-label="Widget title"
            maxLength={36}
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
          <span>One {draft.kind} value per line</span>
          <textarea
            aria-label="Widget values"
            rows={5}
            maxLength={2100}
            value={draft.items.join("\n")}
            onChange={(e) => set({ ...draft, items: e.target.value.split("\n") })}
          />
          <button type="button" onClick={save}>
            Save widget
          </button>
        </>
      )}
    </div>
  );
}
