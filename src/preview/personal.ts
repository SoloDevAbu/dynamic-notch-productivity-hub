import {
  type Request,
  type Item,
  type Agenda,
  type Prefs,
  publish,
  refresh,
  valid,
  day,
} from "../personal/api";
import defaults from "../personal/defaults.json";
import { useHub, engine } from "../engine/state";
const key = "preview-personal";
const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
let items: Item[] = saved.items ?? [],
  prefs: Prefs = valid(saved.prefs) ? saved.prefs : defaults;
const lists: string[] = saved.lists ?? [];
const clock = () => Date.now();
function agenda(): Agenda[] {
  const events = items.filter((i) => i.event).sort((a, b) => a.start - b.start);
  const data: Agenda[] = [];
  for (const kind of ["now", "next", "due"] as const) {
    const item =
      kind === "due"
        ? items.find(
            (i) => !i.event && !i.completed && i.start && Math.max(i.start, i.snoozed) <= clock(),
          )
        : events.find((i) =>
            kind === "next"
              ? i.start > clock()
              : i.start <= clock() && i.start + i.minutes * 60000 > clock(),
          );
    if (item) data.push({ ...item, kind, at: item.start });
  }
  return data;
}
function next(d: Date, rule: string) {
  const n = new Date(d);
  if (rule === "MONTHLY") n.setMonth(n.getMonth() + 1);
  else if (rule === "YEARLY") n.setFullYear(n.getFullYear() + 1);
  else n.setDate(n.getDate() + (rule === "WEEKLY" ? 7 : 1));
  return n;
}
export async function simulate(r: Request) {
  switch (r.op) {
    case "init":
      return { prefs, platform: "preview", agenda: agenda() };
    case "configure":
      prefs = r.prefs;
      break;
    case "save": {
      const i = {
        ...r.item,
        id: r.item.id || crypto.randomUUID(),
        start: r.item.wall ? Date.parse(r.item.wall) : 0,
      };
      items = [i, ...items.filter((v) => v.id !== i.id)];
      break;
    }
    case "get":
      return items.find((i) => i.id === r.id);
    case "list":
      if (lists.includes(r.name)) throw "Duplicate list";
      lists.push(r.name);
      break;
    case "change": {
      const i = items.find((i) => i.id === r.id);
      if (!i) throw "Missing";
      if (r.action === "delete") items = items.filter((v) => v !== i);
      if (r.action === "complete") {
        if (i.repeat) {
          const d = next(new Date(i.start), i.repeat);
          items.push({ ...i, id: crypto.randomUUID(), start: +d, wall: day(d) + i.wall.slice(10) });
          i.repeat = "";
        }
        i.completed = clock();
        engine.present({
          id: "task-success",
          title: "Task completed",
          priority: 3,
          progress: 100,
          expires: clock() + 2000,
        });
      }
      if (r.action === "undo") i.completed = 0;
      if (r.action === "snooze") i.snoozed = Math.max(i.start, clock()) + prefs.snooze * 60000;
      break;
    }
    case "query": {
      const { from, to, view, list, offset, q } = r.query;
      const filtered = items.filter((i) =>
        `${i.title} ${i.body} ${i.location}`.toLowerCase().includes(q.toLowerCase()),
      );
      if (view === "events") {
        const events: Item[] = [];
        for (const i of filtered.filter((i) => i.event && (!list || list === i.color))) {
          let d = new Date(i.start);
          for (let n = 0; n < 50000 && +d < to; n++) {
            if (+d + i.minutes * 60000 > from) events.push({ ...i, at: +d });
            if (!i.repeat) break;
            d = next(d, i.repeat);
          }
        }
        return {
          items: events.slice(0, 80),
          marks: events.map((i) => i.at),
          more: events.length > 80,
        };
      }
      const tasks = filtered
        .filter(
          (i) =>
            !i.event &&
            (!list || list === i.list) &&
            !!i.completed === (view === "completed") &&
            (view === "today"
              ? i.start >= from && i.start < to
              : view === "upcoming"
                ? i.start >= to
                : view === "overdue"
                  ? i.start > 0 && Math.max(i.start, i.snoozed) < clock()
                  : true),
        )
        .sort((a, b) => +b.pinned - +a.pinned || a.start - b.start);
      return { items: tasks.slice(offset, offset + 40), lists, more: tasks.length > offset + 40 };
    }
    default:
      throw "Requires desktop";
  }
  localStorage.setItem(key, JSON.stringify({ prefs, lists, items }));
  publish({ prefs, agenda: agenda() });
  refresh();
}

export function connect() {
  function shortcut(event: KeyboardEvent) {
    if (!event.altKey || !event.shiftKey || event.repeat) return;
    const pair = Object.entries(
      event.ctrlKey || event.metaKey ? useHub.getState().settings.bindings : prefs.keys,
    ).find(([, n]) => event.code === `Digit${n}`);
    if (pair) {
      event.preventDefault();
      void import("../personal/run").then((m) => m.run(pair[0]));
    }
  }
  window.addEventListener("keydown", shortcut);
  return () => window.removeEventListener("keydown", shortcut);
}
