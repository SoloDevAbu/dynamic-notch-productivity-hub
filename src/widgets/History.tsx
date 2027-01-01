import { reminder } from "../personal/api";
import { useState, Fragment, useEffect } from "react";
import {
  Link,
  Image,
  Code,
  File,
  Bell,
  Files,
  Pause,
  Play,
  Copy,
  Eye,
  ClipboardList,
  Settings2,
} from "lucide-react";
import { openSettings, native } from "../engine/bridge";
import {
  request,
  usePage,
  useData,
  configure,
  notify,
  stamp,
  failure,
  type Item,
} from "../hub/api";
import { Clear, More, Tool, PinItem, Menu, Sheet, Thumb, SearchBox, Pages } from "../hub/ui";
const icons = { url: Link, image: Image, code: Code, files: Files, text: File };
function Preview({ item, close }: { item: Item; close: () => void }) {
  const [body, set] = useState("");
  useEffect(() => {
    request<string>({ op: "preview", module: "clipboard", id: item.id, large: true })
      .then(set)
      .catch(failure);
  }, [item.id]);
  return (
    <Sheet
      placement="dialog"
      title={`${item.kind.toUpperCase()} · ${stamp(item.created)}`}
      close={close}
    >
      {item.kind === "image" ? (
        body && <img src={body} alt="Clipboard preview" />
      ) : (
        <pre>{body}</pre>
      )}
      <button
        type="button"
        onClick={() => {
          close();
          copy(item);
        }}
      >
        <Copy />
        Copy
      </button>
    </Sheet>
  );
}
function copy(item: Item) {
  request({ op: "copy", module: "clipboard", id: item.id })
    .then(() => notify("Copied"))
    .catch(failure);
}
export default function History() {
  const [q, setQ] = useState(""),
    [kind, filter] = useState("");
  const [menu, set] = useState<Item>(),
    [preview, view] = useState<Item>();
  const { enabled, paused } = useData((s) => s.prefs.clipboard);
  const page = usePage("clipboard", q, kind);
  return (
    <div className="hub history">
      <div className="tools">
        <SearchBox label="Search history" q={q} set={setQ} />
        <select aria-label="Filter history" value={kind} onChange={(e) => filter(e.target.value)}>
          <option value="">All types</option>
          {Object.keys(icons).map((k) => (
            <option key={k} value={k}>
              {k === "url" ? "URL" : k[0].toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
        {enabled ? (
          <Tool
            label={paused ? "Resume" : "Pause"}
            icon={paused ? Play : Pause}
            click={() => void configure("clipboard", { paused: !paused })}
          />
        ) : (
          <Tool label="Recording settings" icon={Settings2} click={openSettings} />
        )}
        <Clear module="clipboard" />
      </div>
      <div className="results">
        {page.items.map((item, index) => {
          const Icon = icons[item.kind as keyof typeof icons] ?? File;
          return (
            <Fragment key={item.id}>
              {(!index || page.items[index - 1].pinned !== item.pinned) && (
                <small className="group-title">{item.pinned ? "Pinned" : "Recent"}</small>
              )}
              <div className="entry">
                <button
                  onContextMenu={(e) => {
                    e.preventDefault();
                    set(item);
                  }}
                  type="button"
                  className="primary"
                  title="Copy to clipboard"
                  onClick={() => copy(item)}
                  onKeyDown={(e) => {
                    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
                    e.preventDefault();
                    e.currentTarget
                      .closest(".results")
                      ?.querySelectorAll<HTMLButtonElement>(".primary")
                      [index + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
                  }}
                >
                  <span className="tile" data-kind={item.kind}>
                    {item.kind === "image" ? (
                      <Thumb item={item} module="clipboard" fallback={<Image />} />
                    ) : (
                      <Icon />
                    )}
                  </span>
                  <span className="caption">
                    <strong>{item.title || "Image"}</strong>
                    <small>
                      {item.kind.toUpperCase()} · {stamp(item.created)}
                    </small>
                  </span>
                  <Copy />
                </button>
                <PinItem module="clipboard" item={item} />
                <More open={() => set(item)} />
              </div>
            </Fragment>
          );
        })}
        {!page.total && (
          <div className="nothing">
            <ClipboardList />
            {q || kind
              ? "No matching copies"
              : !enabled
                ? "Clipboard recording is off"
                : paused
                  ? "Recording paused"
                  : native
                    ? "Copy something to begin"
                    : "Paste here to simulate a copy"}
            {!enabled && (
              <button type="button" onClick={openSettings}>
                Enable in Clipboard settings
              </button>
            )}
          </div>
        )}
      </div>
      <div className="foot">
        <span className={enabled && !paused ? "live" : ""}>
          ● {!enabled ? "Off" : paused ? "Paused" : native ? "Recording" : "Simulated recording"}
        </span>
        <Pages page={page} />
        <span>{page.total} saved</span>
      </div>
      {menu && (
        <Menu module="clipboard" item={menu} close={() => set(undefined)}>
          <button
            type="button"
            onClick={() => {
              copy(menu);
              set(undefined);
            }}
          >
            <Copy />
            Copy
          </button>
          <button
            type="button"
            onClick={() => {
              view(menu);
              set(undefined);
            }}
          >
            <Eye />
            Preview
          </button>
          {!["image", "files"].includes(menu.kind) && (
            <button
              type="button"
              onClick={() =>
                void request<string>({
                  op: "preview",
                  module: "clipboard",
                  id: menu.id,
                  large: true,
                })
                  .then((body) => {
                    set(undefined);
                    reminder(body, body);
                  })
                  .catch(failure)
              }
            >
              <Bell />
              Create reminder
            </button>
          )}
        </Menu>
      )}
      {preview && <Preview item={preview} close={() => view(undefined)} />}
    </div>
  );
}
