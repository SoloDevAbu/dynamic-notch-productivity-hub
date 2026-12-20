import { useState } from "react";
import { useHub } from "../engine/state";
import { failure } from "../hub/api";
import { Key } from "./Flows";
import { label, useStudio, saveStudio, type Profile } from "./model";
import { builtin, capture, profiles, switchProfile } from "./profiles";
import "./studio.css";
export function ProfileMenu() {
  const s = useStudio();
  return (
    <select
      aria-label="Switch profile"
      className="profile-menu"
      value={s.active ?? "Personal"}
      onChange={(e) => void switchProfile(e.target.value).catch(failure)}
    >
      {profiles(s).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
export default function Profiles() {
  const s = useStudio(),
    list = profiles(s),
    active = s.active ?? "Personal";
  const [name, rename] = useState(""),
    [id, edit] = useState("");
  const keys = useHub((v) => v.settings.bindings);
  function write(rows: Profile[], remove = "") {
    const bindings = { ...keys };
    if (remove) delete bindings[`profile:${remove}`];
    try {
      saveStudio({ profiles: rows }, { bindings });
      rename("");
      edit("");
    } catch (e) {
      failure(e);
    }
  }
  function create(p?: Profile) {
    const key = crypto.randomUUID();
    write([
      ...list,
      {
        ...(!p || p.id === active ? capture(key, name) : p),
        id: key,
        name: p ? `${p.name.slice(0, 45)} copy` : name,
      },
    ]);
  }
  return (
    <div className="studio">
      <div className="studio-line">
        <strong>Active profile</strong>
        <ProfileMenu />
      </div>
      <p>
        Changes to widgets, appearance, Quick Actions and activity preferences follow this profile.
        Files, notes, tasks and running jobs stay shared.
      </p>
      <div className="studio-line">
        <input
          aria-label="Profile name"
          maxLength={50}
          placeholder="Profile name"
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button
          type="button"
          className="primary"
          disabled={!label(name) || list.some((v) => v.name === name) || (!id && list.length >= 25)}
          onClick={() =>
            id ? write(list.map((v) => (v.id === id ? { ...v, name } : v))) : create()
          }
        >
          {id ? "Save name" : "Create from current"}
        </button>
        {id && (
          <button
            type="button"
            onClick={() => {
              edit("");
              rename("");
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {list.map((v) => (
        <div className="studio-line" key={v.id}>
          <span>
            <strong>{v.name}</strong>
            <small>
              {active === v.id ? "Active" : builtin.includes(v.id) ? "Preset" : "Custom"}
            </small>
          </span>
          <Key id={`profile:${v.id}`} />
          <button type="button" disabled={list.length >= 25} onClick={() => create(v)}>
            Duplicate
          </button>
          {!builtin.includes(v.id) && (
            <>
              <button
                type="button"
                onClick={() => {
                  edit(v.id);
                  rename(v.name);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                disabled={active === v.id}
                onClick={() =>
                  write(
                    list.filter((p) => p.id !== v.id),
                    v.id,
                  )
                }
              >
                Delete
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
