import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Video, CalendarDays } from "lucide-react";
import { SearchBox, Tool } from "../hub/ui";
import { native } from "../engine/bridge";
import { blank, call, day, edit, join, usePage, usePersonal } from "./api";
import Editor, { colors, date, time } from "./Editor";
const weekday = new Intl.DateTimeFormat("en", { weekday: "short" });
export function shift(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
export function range(d: Date, view: string, monday: boolean) {
  const month = view === "Month";
  const anchor = month ? new Date(d.getFullYear(), d.getMonth(), 1) : shift(d, 0);
  const step = month ? 42 : view === "Week" ? 7 : view === "Upcoming" ? 30 : 1;
  const start =
    month || step === 7 ? shift(anchor, -((anchor.getDay() + 7 - Number(monday)) % 7)) : anchor;
  return {
    from: +start,
    to: +shift(start, step),
    days: Array.from({ length: step }, (_, i) => shift(start, i)),
  };
}
export default function Calendar() {
  const [d, set] = useState(new Date()),
    [view, select] = useState("Month"),
    [q, search] = useState(""),
    [color, filter] = useState(""),
    [message, status] = useState("");
  const p = usePersonal((s) => s.prefs),
    draft = usePersonal((s) => s.draft);
  const { from, to, days } = useMemo(() => range(d, view, p.monday), [d, view, p.monday]);
  const page = usePage({ from, to, q, view: "events", list: color, offset: 0 });
  const month = view === "Month",
    week = view === "Week";
  const items = useMemo(
    () =>
      [...page.items, ...(color ? [] : (page.external ?? []))].sort(
        (a, b) => (a.at ?? a.start) - (b.at ?? b.start),
      ),
    [page, color],
  );
  const marks = useMemo(
    () =>
      new Set(
        [...(page.marks ?? []), ...items.map((i) => i.at ?? i.start)].map((ms) =>
          day(new Date(ms)),
        ),
      ),
    [items, page],
  );
  const selected = day(d),
    today = day(new Date());
  const shown =
    month && !q && !color
      ? items.filter((i) => day(new Date(i.at ?? i.start)) === selected)
      : items;
  function move(n: number) {
    set(month ? new Date(d.getFullYear(), d.getMonth() + n, 1) : shift(d, n * days.length));
  }
  function file(read: boolean) {
    status("");
    void call<number | null>({ op: "ics", import: read })
      .then((n) => {
        if (n !== null) status(read ? `${n} added` : "Exported");
      })
      .catch((e) => status(String(e)));
  }
  if (draft?.event) return <Editor item={draft} />;
  return (
    <div className="hub planner">
      <div className="tools">
        <Tool icon={ChevronLeft} label="Previous date" click={() => move(-1)} />
        <button type="button" title="Today" onClick={() => set(new Date())}>
          {d.toLocaleDateString(
            [],
            month ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" },
          )}
        </button>
        <Tool icon={ChevronRight} label="Next date" click={() => move(1)} />
        <select aria-label="Calendar view" value={view} onChange={(e) => select(e.target.value)}>
          {["Day", "Week", "Month", "Upcoming"].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <SearchBox label="Search events" q={q} set={search} />
        <Tool label="New event" icon={Plus} active click={() => edit(blank(true, d))} />
      </div>
      <div className="results agenda-layout" data-month={month}>
        {(month || week) && (
          <div className="month-grid">
            {days.slice(0, 7).map((v) => (
              <small key={+v}>{weekday.format(v)}</small>
            ))}
            {days.map((v) => (
              <button
                type="button"
                key={+v}
                aria-label={day(v)}
                aria-pressed={day(v) === selected}
                data-out={month && v.getMonth() !== d.getMonth()}
                data-today={day(v) === today}
                data-mark={marks.has(day(v))}
                onClick={() => set(v)}
              >
                {v.getDate()}
              </button>
            ))}
          </div>
        )}
        <div className="day-list">
          <strong>
            {month && !q && !color
              ? (today === selected ? "Today · " : "") + date(+d)
              : `${view} · ${shown.length}`}
          </strong>
          {!shown.length && (
            <div className="empty-day">
              <CalendarDays size={20} />
              No events
            </div>
          )}
          {shown.map((i) => (
            <div
              key={`${i.id}-${i.at}`}
              className="entry"
              style={{ borderLeft: `3px solid ${i.color || colors[0]}` }}
            >
              <button type="button" className="primary" onClick={() => edit(i)}>
                <span className="caption">
                  <strong>{i.title}</strong>
                  <small>
                    {(!month || q || color) && `${date(i.at ?? i.start)} · `}
                    {i.all ? "All day" : time(i.at ?? i.start, p.hour24)}
                    {i.location && ` · ${i.location}`}
                    {i.repeat && " ↻"}
                  </small>
                </span>
              </button>
              {i.url && <Tool icon={Video} label={`Join ${i.title}`} click={() => join(i.url)} />}
            </div>
          ))}
          {page.more && <small>First 80 results · narrow the range</small>}
        </div>
      </div>
      <div className="foot">
        <button type="button" onClick={() => set(new Date())}>
          Today
        </button>
        <select
          aria-label="Event color filter"
          value={color}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All colors</option>
          {[...new Set([...colors, ...page.items.map((i) => i.color), color])]
            .filter(Boolean)
            .map((c, i) => (
              <option key={c} value={c}>
                {["Lilac", "Mint", "Peach", "Rose", "Sky"][i] ?? c}
              </option>
            ))}
        </select>
        <span role="status">
          {message ||
            (page.external === null ? "Check calendar access" : native ? "" : "Desktop ICS")}
        </span>
        <button type="button" disabled={!native} onClick={() => file(true)}>
          Import
        </button>
        <button type="button" disabled={!native} onClick={() => file(false)}>
          Export
        </button>
      </div>
    </div>
  );
}
