import { useState } from "react";
import { Plus, ListPlus, Pin, Timer, AlarmClock } from "lucide-react";
import { SearchBox, Tool } from "../hub/ui";
import { failure } from "../hub/api";
import { blank, call, change, edit, usePage, usePersonal } from "./api";
import { run } from "./run";
import Editor, { date, time } from "./Editor";
export default function Tasks() {
  const [view, set] = useState("all"),
    [q, search] = useState(""),
    [list, filter] = useState(""),
    [offset, page] = useState(0),
    [name, add] = useState<string | null>(null);
  const draft = usePersonal((s) => s.draft),
    p = usePersonal((s) => s.prefs);
  const d = new Date(),
    from = d.setHours(0, 0, 0, 0),
    to = d.setDate(d.getDate() + 1);
  const { items, more, lists = [] } = usePage({ from, to, q, view, list, offset });
  if (draft && !draft.event) return <Editor item={draft} lists={lists} />;
  return (
    <div className="hub planner">
      <div className="tools">
        <select
          aria-label="Task view"
          value={view}
          onChange={(e) => {
            set(e.target.value);
            page(0);
          }}
        >
          {["All", "Today", "Upcoming", "Overdue", "Completed"].map((v) => (
            <option key={v} value={v.toLowerCase()}>
              {v}
            </option>
          ))}
        </select>
        <SearchBox
          label="Search tasks"
          q={q}
          set={(v) => {
            search(v);
            page(0);
          }}
        />
        <Tool icon={Plus} label="New reminder" active click={() => edit({ ...blank(false), list })}>
          New
        </Tool>
      </div>
      <div className="results">
        {!items.length && (
          <div className="nothing">No {view === "completed" ? "completed " : ""}tasks here</div>
        )}
        {items.map((i) => {
          const due = Math.max(i.snoozed, i.start),
            late = due > 0 && due < Date.now() && !i.completed;
          return (
            <div className="entry task-row" key={i.id}>
              <input
                type="checkbox"
                aria-label={(i.completed ? "Reopen " : "Complete ") + i.title}
                checked={!!i.completed}
                onChange={() => void change(i.id, i.completed ? "undo" : "complete").catch(failure)}
              />
              <button type="button" className="primary" onClick={() => edit(i)}>
                <span className="caption">
                  <strong>
                    {i.pinned && "◆ "}
                    {i.title}
                  </strong>
                  <small data-late={late}>
                    {late ? "Overdue · " : i.snoozed ? "Snoozed · " : ""}
                    {due
                      ? `${date(due)} ${time(due, p.hour24)}`
                      : i.completed
                        ? `Done ${date(i.completed)}`
                        : "No deadline"}
                    {i.repeat && " ↻"} · {i.list || "Inbox"}
                  </small>
                </span>
                <b data-priority={i.priority}>{"!".repeat(i.priority)}</b>
              </button>
              {!i.completed && (
                <>
                  {i.start > 0 && (
                    <Tool
                      label={`Snooze ${i.title}`}
                      icon={AlarmClock}
                      click={() => void change(i.id, "snooze").catch(failure)}
                    />
                  )}
                  <Tool
                    label={`Focus on ${i.title}`}
                    icon={Timer}
                    click={() => run("focus", false, i.title)}
                  />
                  <Tool
                    label={`Pin ${i.title}`}
                    icon={Pin}
                    active={i.pinned}
                    click={() =>
                      void call({ op: "save", item: { ...i, pinned: !i.pinned } }).catch(failure)
                    }
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="foot">
        {name === null ? (
          <div className="tools">
            <select
              aria-label="Filter list"
              value={list}
              onChange={(e) => {
                filter(e.target.value);
                page(0);
              }}
            >
              <option value="">All lists</option>
              {lists.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <Tool icon={ListPlus} label="New list" click={() => add("")} />
          </div>
        ) : (
          <form
            className="tools"
            onSubmit={(e) => {
              e.preventDefault();
              void call({ op: "list", name })
                .then(() => {
                  filter(name);
                  add(null);
                  page(0);
                })
                .catch(failure);
            }}
          >
            <input
              aria-label="List name"
              placeholder="List name"
              required
              value={name}
              maxLength={60}
              onChange={(e) => add(e.target.value)}
            />
            <button type="submit">Add</button>
            <button type="button" onClick={() => add(null)}>
              Cancel
            </button>
          </form>
        )}
        {(more || offset > 0) && (
          <div className="tools">
            <button type="button" disabled={!offset} onClick={() => page(offset - 40)}>
              Previous
            </button>
            <button type="button" disabled={!more} onClick={() => page(offset + 40)}>
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
