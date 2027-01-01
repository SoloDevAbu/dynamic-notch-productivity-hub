import { useVisibleImage } from "../hub/images";
import { useDeferredValue, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppWindow,
  Calculator,
  Terminal,
  Settings,
  FileText,
  Folder,
  Globe,
  Plus,
  Star,
  Pin,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  ArrowUpRight,
  Search,
  CornerDownLeft,
  Map as MapIcon,
  Camera,
  Clock,
  Trash2,
} from "lucide-react";
import { engine } from "../engine/state";
import { native } from "../engine/bridge";
import { Sheet, Tool, More } from "../hub/ui";
import { failure, notify } from "../hub/api";
import {
  utility,
  subscribeCatalog,
  catalog,
  useUtils,
  type Entry,
  type Launch,
} from "../utilities/api";
import { createIndex, shortcut } from "../utilities/search";

function Icon({ entry }: { entry: Entry }) {
  const { id, label, kind, available } = entry;
  const { ref, src } = useVisibleImage(
    native && available && kind !== "web",
    useCallback(() => utility<string>({ op: "launch", id, action: "icon" }), [id]),
  );
  const EntryIcon =
    kind === "folder"
      ? Folder
      : kind === "file"
        ? FileText
        : kind === "web"
          ? Globe
          : ((
              {
                Calculator,
                Terminal,
                Settings,
                Maps: MapIcon,
                Camera,
                "Text Editor": FileText,
              } as Record<string, typeof AppWindow>
            )[label] ?? AppWindow);
  return (
    <span ref={ref} className="app-icon" data-kind={kind}>
      {src ? <img src={src} alt="" /> : <EntryIcon />}
    </span>
  );
}
export function Launcher({ manage = false }: { manage?: boolean }) {
  useEffect(subscribeCatalog, []);
  const items = useUtils((s) => s.catalog),
    prefs = useUtils((s) => s.prefs.launcher);
  const [q, search] = useState(""),
    [choice, select] = useState(0);
  const [menu, setMenu] = useState<Entry>(),
    [add, setAdd] = useState(false);
  const [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const index = useMemo(() => createIndex(items, prefs.fuzzy), [items, prefs.fuzzy]);
  const query = useDeferredValue(q);
  const results = useMemo(() => index(query), [index, query]);
  const current = Math.min(choice, Math.max(results.length - 1, 0));
  const start = Math.floor(current / 24) * 24;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!manage) input.current?.focus();
  }, [manage]);
  useEffect(() => {
    list.current
      ?.querySelectorAll(".launch-entry")
      [current % 24]?.scrollIntoView({ block: "nearest" });
  }, [current]);
  async function run(action: Launch["action"], entry?: Entry) {
    const release = engine.hold();
    try {
      setError("");
      const result = await utility<boolean>({
        op: "launch",
        action,
        id: entry?.id,
        name: name.trim(),
        address: url.trim(),
      });
      if (result === false) return;
      setMenu(undefined);
      setAdd(false);
      setName("");
      setUrl("");
      if (action === "open" && native) engine.send("escape");
      if (action === "refresh") notify("Index refreshed");
      if (!native) await catalog();
    } catch (e) {
      if (add) setError("Check the address, name or file type.");
      else failure(e);
    } finally {
      release();
    }
  }
  function group(i: Entry) {
    return q
      ? "Results"
      : i.position !== null
        ? "Favourites"
        : i.recent
          ? "Recent"
          : "Applications";
  }
  return (
    <div className="hub launcher">
      <div className="tools">
        <label className="find">
          <Search size={15} />
          <input
            ref={input}
            aria-label="Search launcher"
            placeholder="Search apps and shortcuts"
            type="search"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              select(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              const latest =
                query === q || !["Enter", "ArrowUp", "ArrowDown"].includes(e.key)
                  ? results
                  : index(q);
              if (["ArrowUp", "ArrowDown"].includes(e.key) && latest.length) {
                e.preventDefault();
                const next =
                  (current + (e.key === "ArrowUp" ? -1 : 1) + latest.length) % latest.length;
                select(next);
              }
              if (e.key === "Enter" && latest[current]) {
                e.preventDefault();
                void run("open", latest[current]);
              }
              if (e.key === "Escape" && !manage) {
                e.preventDefault();
                engine.send("escape");
              }
            }}
          />
        </label>
        <Tool label="Refresh applications" icon={RefreshCw} click={() => void run("refresh")} />
        <Tool label="Add shortcut" icon={Plus} active click={() => setAdd(true)}>
          Add
        </Tool>
      </div>
      <div className="results" ref={list}>
        {start > 0 && (
          <button type="button" onClick={() => select(start - 24)}>
            Previous results
          </button>
        )}
        {results.slice(start, start + 24).map((entry, i) => (
          <div key={entry.id}>
            {(!i || group(results[start + i - 1]) !== group(entry)) && (
              <small className="group-title">{group(entry)}</small>
            )}
            <div className="launch-entry" data-selected={start + i === current}>
              <button
                type="button"
                className="launch-open"
                onClick={() => void run("open", entry)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu(entry);
                }}
              >
                <Icon entry={entry} />
                <strong>{entry.label}</strong>
                {entry.pinned && <Pin size={12} />}
                {entry.recent !== null && entry.position !== null && (
                  <Clock size={12} aria-label="Recently launched" />
                )}
                <small>{entry.available ? entry.kind : "Unavailable"}</small>
              </button>
              <Tool
                icon={Star}
                active={entry.position !== null}
                label={(entry.position === null ? "Favourite " : "Unfavourite ") + entry.label}
                click={() => void run(entry.position === null ? "favorite" : "unfavorite", entry)}
              />
              <More open={() => setMenu(entry)} />
            </div>
          </div>
        ))}
        {results.length > start + 24 && (
          <button type="button" onClick={() => select(start + 24)}>
            More results
          </button>
        )}
        {!results.length && (
          <div className="nothing">
            <Search />
            {q ? "No matches" : "Add a shortcut or refresh applications"}
          </div>
        )}
      </div>
      <div className="foot">
        <span>↑ ↓ Select</span>
        <span>
          <CornerDownLeft size={11} /> Open
        </span>
        <span>{shortcut(prefs.shortcut)}</span>
      </div>
      {menu && (
        <Sheet
          placement={manage ? undefined : "actions"}
          title={menu.label}
          close={() => setMenu(undefined)}
        >
          <button type="button" onClick={() => void run("open", menu)}>
            <ArrowUpRight />
            Open
          </button>
          {menu.position !== null && (
            <>
              <button type="button" onClick={() => void run("pin", menu)}>
                <Pin />
                {menu.pinned ? "Unpin" : "Pin"}
              </button>
              <button type="button" onClick={() => void run("up", menu)}>
                <ArrowUp />
                Move up
              </button>
              <button type="button" onClick={() => void run("down", menu)}>
                <ArrowDown />
                Move down
              </button>
            </>
          )}
          {menu.recent !== null && (
            <button type="button" onClick={() => void run("forget", menu)}>
              <Clock />
              Forget launch
            </button>
          )}
          {menu.custom && (
            <button className="destructive" type="button" onClick={() => void run("remove", menu)}>
              <Trash2 />
              Delete shortcut
            </button>
          )}
        </Sheet>
      )}
      {add && (
        <Sheet
          placement={manage ? undefined : "dialog"}
          title="Add shortcut"
          close={() => {
            setAdd(false);
            setError("");
          }}
        >
          <input
            className="add-field"
            aria-label="Shortcut name"
            placeholder="Name (optional for files)"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" onClick={() => void run("app")}>
            <AppWindow />
            Choose application
          </button>
          <button type="button" onClick={() => void run("file")}>
            <FileText />
            Choose file
          </button>
          <button type="button" onClick={() => void run("folder")}>
            <Folder />
            Choose folder
          </button>
          <input
            className="add-field"
            aria-label="Website address"
            type="url"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button type="button" disabled={!name.trim() || !url} onClick={() => void run("web")}>
            <Globe />
            Save website
          </button>
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </div>
  );
}
export default function LauncherWidget() {
  return <Launcher />;
}
