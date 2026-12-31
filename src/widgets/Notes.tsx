import { reminder } from "../personal/api";
import { lazy, Suspense, useState, useEffect, useRef } from "react";
import {
  Plus,
  NotebookPen,
  ChevronLeft,
  Bold,
  Italic,
  Heading,
  Eye,
  Pen,
  Copy,
  Download,
  Bell,
  Files,
  ArrowDownWideNarrow,
} from "lucide-react";
import {
  useData,
  request,
  usePage,
  notify,
  configure,
  refresh,
  failure,
  stamp,
  type Note,
  type Item,
} from "../hub/api";
import { Menu, More, PinItem, SearchBox, Pages, Tool } from "../hub/ui";
import { stage, recover, forget, commit, counts } from "../hub/drafts";
import { engine } from "../engine/state";
const Markdown = lazy(() => import("../hub/Markdown"));
function Editor({ initial, back }: { initial: Note; back: () => void }) {
  const prefs = useData((s) => s.prefs.notes);
  const [note, set] = useState(initial);
  const [preview, toggle] = useState(prefs.preview && !!initial.body && initial.markdown);
  const [status, show] = useState("Saved");
  const ref = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<Note | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef(Promise.resolve());
  function flush() {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return inflight.current;
    pending.current = undefined;
    const job = commit(next);
    inflight.current = job;
    job.then(
      () => {
        if (!pending.current && inflight.current === job) show("Saved");
      },
      () => {
        if (!pending.current && inflight.current === job) {
          pending.current = next;
          show("Retry save");
        }
      },
    );
    return job;
  }
  function edit(fields: Partial<Note>) {
    const next = { ...note, ...fields };
    set(next);
    pending.current = next;
    stage(next);
    show("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 400);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: flush reads refs and must run only on exit
  useEffect(() => {
    ref.current?.focus();
    if (recover(initial.id)) edit({});
    const save = () => {
      void flush();
    };
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, []);
  function action(type: "back" | "copy" | "txt" | "md") {
    const release = engine.hold();
    flush()
      .then(async () => {
        if (type === "back") {
          back();
          notify("Note saved");
        } else if (type === "copy") {
          await request({ op: "copy", module: "notes", id: note.id });
          notify("Note copied");
        } else if (await request<boolean>({ op: "export", id: note.id, markdown: type === "md" }))
          notify("Note exported");
      })
      .catch(failure)
      .finally(release);
  }
  function format(mark: string) {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const start = el.selectionStart,
      end = el.selectionEnd;
    const text = note.body.slice(start, end) || "text";
    const insert = mark + text + (mark === "# " ? "" : mark);
    // Native edit commands preserve the textarea undo stack on WebKit and WebView2.
    if (!document.execCommand("insertText", false, insert))
      edit({ body: note.body.slice(0, start) + insert + note.body.slice(end) });
    el.setSelectionRange(start + mark.length, start + mark.length + text.length);
  }
  const count = counts(note.body);
  return (
    <div className="hub editor">
      <div className="tools">
        <Tool icon={ChevronLeft} label="All notes" click={() => action("back")} />
        <input
          maxLength={120}
          aria-label="Note title"
          value={note.title}
          onChange={(e) => edit({ title: e.target.value })}
          placeholder="Untitled"
        />
        <button
          type="button"
          aria-label="Markdown mode"
          aria-pressed={note.markdown}
          onClick={() => {
            toggle(false);
            edit({ markdown: !note.markdown });
          }}
        >
          {note.markdown ? "MD" : "TXT"}
        </button>
        {note.markdown && (
          <Tool
            icon={preview ? Pen : Eye}
            label={preview ? "Edit" : "Markdown preview"}
            active={preview}
            click={() => toggle(!preview)}
          />
        )}
        <Tool icon={Copy} label="Copy note" click={() => action("copy")} />
      </div>
      {preview ? (
        <div className="markdown" style={{ fontSize: prefs.font }}>
          <Suspense>
            <Markdown body={note.body} />
          </Suspense>
        </div>
      ) : (
        <textarea
          aria-label="Note body"
          maxLength={250000}
          ref={ref}
          style={{ fontSize: prefs.font }}
          placeholder="Write something…"
          value={note.body}
          onChange={(e) => edit({ body: e.target.value })}
          onBlur={() => void flush()}
          onKeyDown={(e) => {
            if (!e.metaKey && !e.ctrlKey) return;
            const k = e.key.toLowerCase();
            if (k === "s") {
              e.preventDefault();
              void flush();
            }
            if (note.markdown && (k === "b" || k === "i")) {
              e.preventDefault();
              format(k === "b" ? "**" : "*");
            }
          }}
        />
      )}
      <div className="foot">
        {note.markdown && !preview && (
          <div className="tools">
            <Tool icon={Bold} label="Bold" click={() => format("**")} />
            <Tool icon={Italic} label="Italic" click={() => format("*")} />
            <Tool icon={Heading} label="Heading" click={() => format("# ")} />
          </div>
        )}
        <span>
          {count.words} words · {count.characters} chars
        </span>
        <button type="button" onClick={() => void flush()}>
          {status}
        </button>
        <Tool icon={Download} label="Export TXT" click={() => action("txt")}>
          TXT
        </Tool>
        <Tool icon={Download} label="Export Markdown" click={() => action("md")}>
          MD
        </Tool>
      </div>
    </div>
  );
}
export default function Notes() {
  const notes = useData((s) => s.prefs.notes);
  const createNote = useData((s) => s.createNote);
  const ready = useData((s) => s.ready);
  const [q, setQ] = useState("");
  const [note, open] = useState<Note | undefined>(() => recover());
  const [menu, set] = useState<Item>();
  const page = usePage("notes", q, "", !note);
  function create() {
    const next = { id: crypto.randomUUID(), title: "", body: "", markdown: notes.markdown };
    stage(next);
    open(next);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: one creation per shortcut event
  useEffect(() => {
    if (ready && createNote) {
      useData.setState({ createNote: false });
      create();
    }
  }, [ready, createNote]);
  function load(id: string, duplicate = false) {
    set(undefined);
    request<Note>({ op: "note", id })
      .then((original) => {
        const n = recover(id) ?? original;
        if (duplicate) {
          const copy = {
            ...n,
            id: crypto.randomUUID(),
            title: `${(n.title || "Untitled").slice(0, 110)} copy`,
          };
          stage(copy);
          open(copy);
        } else open(n);
      })
      .catch(failure);
  }
  if (note)
    return (
      <Editor
        key={note.id}
        initial={note}
        back={() => {
          open(undefined);
          setQ("");
        }}
      />
    );
  const sorted = notes.sort === "modified";
  return (
    <div className="hub notes">
      <div className="tools">
        <SearchBox label="Search notes" q={q} set={setQ} />
        <Tool
          icon={ArrowDownWideNarrow}
          label="Sort notes"
          click={() => void configure("notes", { sort: sorted ? "created" : "modified" })}
        >
          {sorted ? "Edited" : "Created"}
        </Tool>
        <Tool icon={Plus} label="New note" active click={create}>
          New note
        </Tool>
      </div>
      <div className="results">
        {page.items.map((item) => (
          <div key={item.id} className="entry">
            <button
              onContextMenu={(e) => {
                e.preventDefault();
                set(item);
              }}
              type="button"
              className="primary"
              onClick={() => load(item.id)}
            >
              <span className="tile" data-kind="note">
                <NotebookPen />
              </span>
              <span className="caption">
                <strong>{item.title || "Untitled"}</strong>
                <small>
                  {item.markdown ? "Markdown" : "Text"} ·{" "}
                  {stamp(sorted ? item.modified : item.created)}
                </small>
              </span>
            </button>
            <PinItem module="notes" item={item} />
            <More open={() => set(item)} />
          </div>
        ))}
        {!page.total && (
          <div className="nothing">
            <NotebookPen />
            {q ? "No matching notes" : "Create a note to get started"}
          </div>
        )}
      </div>
      <div className="foot">
        <span>{page.total} notes</span>
        <Pages page={page} />
        <span>
          {notes.shortcut === "Off" ? "" : notes.shortcut.replace("CommandOrControl", "Ctrl / ⌘")}
        </span>
      </div>
      {menu && (
        <Menu
          module="notes"
          item={menu}
          close={() => set(undefined)}
          remove={() =>
            request({ op: "remove", module: "notes", id: menu.id, all: false })
              .then(() => {
                forget(menu.id);
                refresh();
                notify("Note deleted");
              })
              .catch(failure)
          }
        >
          <button
            type="button"
            onClick={() =>
              void request<Note>({ op: "note", id: menu.id })
                .then((n) => {
                  set(undefined);
                  reminder(n.title || n.body, n.body);
                })
                .catch(failure)
            }
          >
            <Bell />
            Create reminder
          </button>
          <button type="button" onClick={() => load(menu.id, true)}>
            <Files />
            Duplicate
          </button>
          <button type="button" onClick={() => load(menu.id)}>
            <Pen />
            Edit
          </button>
        </Menu>
      )}
    </div>
  );
}
