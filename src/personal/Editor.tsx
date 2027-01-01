import { DueField } from "./DueField";
import { useEffect, useState } from "react";
import { ChevronLeft, Pin, Trash2, Check } from "lucide-react";
import { Tool } from "../hub/ui";
import { engine } from "../engine/state";
import { call, change, edit, join, meeting, reminder, usePersonal, type Item } from "./api";
import "./personal.css";

export const colors = ["#b5a2ff", "#80d8c2", "#ffbd85", "#f3899d", "#8dbfff"];
export function time(ms: number, hour24: boolean) {
  return new Date(ms).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: !hour24,
  });
}
export function date(ms: number) {
  return new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" });
}
export default function Editor({ item, lists = [] }: { item: Item; lists?: string[] }) {
  const [error, setError] = useState(""),
    [remove, setRemove] = useState(false),
    [busy, setBusy] = useState(false);
  const patch = (values: Partial<Item>) => edit({ ...item, ...values });
  const { id, event, external, wall } = item;
  const prefs = usePersonal((s) => s.prefs);
  useEffect(() => engine.hold(), []);
  function submit() {
    if (busy) return;
    if (!remove && ((event && !wall) || !item.title.trim() || (item.url && !meeting(item.url))))
      return setError("Check title, date and link");
    const data = { ...item };
    delete data.at;
    delete data.external;
    setBusy(true);
    void (remove ? change(id, "delete") : call({ op: "save", item: data }))
      .then(() => edit(null))
      .catch((e) => {
        setBusy(false);
        setError(String(e));
      });
  }
  const field = (key: "url" | "title" | "location" | "zone", name: string) => (
    <input
      aria-label={name}
      placeholder={name}
      value={item[key]}
      maxLength={key === "url" ? 2048 : 200}
      onChange={(e) => patch({ [key]: e.target.value })}
    />
  );
  return (
    <div className="hub planner">
      <div className="tools">
        <Tool icon={ChevronLeft} label="Back" click={() => edit(null)} />
        <strong className="caption">
          {external
            ? "Read only"
            : (id ? "Edit " : "New ") +
              (event ? (item.repeat ? "event series" : "event") : "reminder")}
        </strong>
        {event && (
          <button type="button" onClick={() => reminder(item.title, item.body)}>
            Create task
          </button>
        )}
        {item.url && meeting(item.url) && (
          <button type="button" onClick={() => join(item.url)}>
            Join
          </button>
        )}
        {!external && id && (
          <Tool icon={Trash2} active={remove} label="Delete" click={() => setRemove(!remove)} />
        )}
        {!external && (
          <button type="button" className="accept" onClick={submit} disabled={busy}>
            <Check />
            {remove ? "Confirm delete" : "Save"}
          </button>
        )}
      </div>
      {error && <div role="alert">{error}</div>}
      {external ? (
        <div className="results">
          <strong>{item.title}</strong>
          <p>
            {date(item.start)} · {item.all ? "All day" : time(item.start, prefs.hour24)} ·{" "}
            {item.location}
          </p>
          <p>{item.body}</p>
        </div>
      ) : (
        <form
          className="results planner-fields"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="tools">
            {field("title", "Title")}
            {!event && (
              <Tool
                icon={Pin}
                label="Pin task"
                active={item.pinned}
                click={() => patch({ pinned: !item.pinned })}
              />
            )}
          </div>
          <div className="tools">
            {!event ? (
              <DueField wall={wall} change={(wall) => patch({ wall })} />
            ) : (
              <input
                aria-label="Starts"
                type={item.all ? "date" : "datetime-local"}
                value={item.all ? wall.slice(0, 10) : wall}
                onChange={(e) => patch({ wall: e.target.value + (item.all ? "T00:00" : "") })}
              />
            )}
            {event ? (
              <label>
                <input
                  type="checkbox"
                  checked={item.all}
                  onChange={(e) =>
                    patch({
                      all: e.target.checked,
                      minutes: e.target.checked ? 1440 : 60,
                      wall: wall.slice(0, 10) + (e.target.checked ? "T00:00" : "T09:00"),
                    })
                  }
                />{" "}
                All day
              </label>
            ) : (
              <select
                aria-label="Priority"
                value={item.priority}
                onChange={(e) => patch({ priority: +e.target.value })}
              >
                {["Normal", "Low", "Medium", "High"].map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="tools">
            <select
              aria-label="Repeat"
              value={item.repeat}
              onChange={(e) => patch({ repeat: e.target.value })}
            >
              {["", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"].map((n) => (
                <option key={n} value={n}>
                  {n.toLowerCase() || "Once"}
                </option>
              ))}
            </select>
            {wall && <>{field("zone", "Time zone")}</>}
            {!event && (
              <select
                aria-label="Task list"
                value={item.list}
                onChange={(e) => patch({ list: e.target.value })}
              >
                <option value="">Inbox</option>
                {lists.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )}
          </div>
          {event && (
            <>
              <div className="tools">
                {!item.all && (
                  <label>
                    Minutes{" "}
                    <input
                      type="number"
                      aria-label="Minutes"
                      min={1}
                      max={10080}
                      value={item.minutes}
                      onChange={(e) => patch({ minutes: +e.target.value })}
                    />
                  </label>
                )}
                <select
                  aria-label="Event reminder"
                  value={item.lead}
                  onChange={(e) => patch({ lead: +e.target.value })}
                >
                  {[...new Set([-1, 0, 5, 10, 15, 30, 60, 1440, item.lead])].map((v) => (
                    <option key={v} value={v}>
                      {v < 0 ? "No alert" : v ? `${v}m before` : "At start"}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Event color"
                  type="color"
                  value={item.color || colors[0]}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </div>
              {field("location", "Location")}
              {field("url", "Meeting URL")}
            </>
          )}
          <textarea
            aria-label="Description"
            maxLength={4000}
            placeholder="Description"
            value={item.body}
            onChange={(e) => patch({ body: e.target.value })}
          />
          <button className="sr-only" type="submit">
            Save changes
          </button>
        </form>
      )}
    </div>
  );
}
