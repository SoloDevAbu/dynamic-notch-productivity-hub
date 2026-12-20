import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { useEffect, useState } from "react";
import { engine, useHub } from "../engine/state";
import { native, focus, preferencesWindow } from "../engine/bridge";
import { failure } from "../hub/api";
import defaults from "./defaults.json";

export type Prefs = Omit<typeof defaults, "keys" | "hidden" | "names" | "calendars"> & {
  keys: Record<string, number>;
  names: Record<string, string>;
  hidden: string[];
  calendars: string[];
};
export type Item = {
  id: string;
  event: boolean;
  title: string;
  body: string;
  location: string;
  url: string;
  color: string;
  wall: string;
  zone: string;
  start: number;
  minutes: number;
  all: boolean;
  repeat: string;
  lead: number;
  pinned: boolean;
  priority: number;
  list: string;
  completed: number;
  snoozed: number;
  at?: number;
  external?: boolean;
};
export type Agenda = Pick<Item, "id" | "title" | "url" | "lead"> & {
  kind: "next" | "now" | "due";
  at: number;
};
export type Query = {
  view: string;
  from: number;
  to: number;
  q: string;
  list: string;
  offset: number;
};
type Page = {
  items: Item[];
  lists?: string[];
  marks?: number[];
  more: boolean;
  external?: Item[] | null;
};
export type Request =
  | { op: "init" | "shortcuts" }
  | { op: "calendars"; ask: boolean }
  | { op: "configure"; prefs: Prefs }
  | { op: "query"; query: Query }
  | { op: "save"; item: Item }
  | { op: "change"; id: string; action: string }
  | { op: "get"; id: string }
  | { op: "join"; url: string }
  | { op: "list"; name: string }
  | { op: "ics"; import: boolean }
  | { op: "system"; action: string; confirmed: boolean };
export type State = { prefs: Prefs; platform: string; agenda: Agenda[] };
export const usePersonal = create(() => ({
  prefs: defaults as Prefs,
  platform: "",
  agenda: [] as Agenda[],
  revision: 0,
  draft: null as Item | null,
  confirm: "",
  actionTab: "",
  task: "",
}));
export async function call<T = void>(request: Request): Promise<T> {
  if (import.meta.env.MODE !== "desktop")
    return (await import("../preview/personal")).simulate(request) as Promise<T>;
  return invoke<T>("personal", { request });
}
export function valid(p: Prefs) {
  const unique = (a: unknown[]) => Array.isArray(a) && new Set(a).size === a.length;
  return (
    !!p &&
    Object.entries(defaults).every(([k, v]) => typeof v === typeof p[k as keyof Prefs]) &&
    Array.isArray(p.calendars) &&
    p.calendars.length <= 100 &&
    p.calendars.every((s) => typeof s === "string" && s.length <= 512) &&
    Number.isInteger(p.lead) &&
    p.lead >= 0 &&
    p.lead <= 1440 &&
    Number.isInteger(p.snooze) &&
    p.snooze > 0 &&
    p.snooze <= 1440 &&
    !!p.keys &&
    !!p.names &&
    unique(p.order) &&
    p.order.length <= 100 &&
    unique(p.pins) &&
    unique(p.hidden) &&
    unique(Object.values(p.keys)) &&
    Object.values(p.keys).every((n) => Number.isInteger(n) && n >= 1 && n <= 9) &&
    [
      ...defaults.order,
      ...p.pins,
      ...p.hidden,
      ...Object.keys(p.keys),
      ...Object.keys(p.names),
    ].every((k) => p.order.includes(k)) &&
    p.order.every(
      (k) =>
        typeof k === "string" &&
        (defaults.order.includes(k) ||
          (/^(app|apple):.+/.test(k) &&
            k.length <= 512 &&
            typeof p.names[k] === "string" &&
            p.names[k].length > 0 &&
            p.names[k].length <= 512)),
    )
  );
}
export const pad = (n: number) => String(n).padStart(2, "0");
export function day(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function blank(event: boolean, d = new Date()): Item {
  const next = new Date(Date.now() + 3600000);
  return {
    id: "",
    event,
    title: "",
    body: "",
    location: "",
    url: "",
    color: "#b5a2ff",
    wall: event ? `${day(d)}T${pad(next.getHours())}:00` : "",
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    start: 0,
    minutes: 60,
    all: false,
    repeat: "",
    lead: event ? usePersonal.getState().prefs.lead : 0,
    pinned: false,
    priority: 0,
    list: "",
    completed: 0,
    snoozed: 0,
  };
}
export function meeting(s: string) {
  try {
    const u = new URL(s);
    return (
      /^https?:\/\//.test(s) &&
      !/[\\\s]/.test(s) &&
      s.length <= 2048 &&
      !!u.host &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
export function join(url: string) {
  if (meeting(url)) void call({ op: "join", url }).catch(failure);
}
export const edit = (draft: Item | null) =>
  usePersonal.setState({
    draft: draft && !draft.zone ? { ...draft, zone: blank(false).zone } : draft,
  });
export function open(widget: string) {
  engine.select(widget);
  if (useHub.getState().widget !== widget) {
    failure("Enable this widget first");
    return false;
  }
  engine.send("expand");
  focus(true);
  return true;
}
export function reminder(title = "", body = "") {
  if (open("tasks"))
    edit({
      ...blank(false),
      title: title.replace(/\s+/g, " ").slice(0, 120),
      body: body.slice(0, 2000),
    });
}
export const change = (id: string, action: string) => call({ op: "change", id, action });
export function refresh() {
  usePersonal.setState((s) => ({ revision: s.revision + 1 }));
}
export function usePage(query: Query) {
  const [page, set] = useState<Page>({ items: [], more: false });
  const revision = usePersonal((s) => s.revision),
    key = JSON.stringify([query, revision]);
  useEffect(() => {
    let current = true;
    const [q]: [Query, number] = JSON.parse(key);
    const timer = setTimeout(
      () => {
        call<Page>({ op: "query", query: q })
          .then((p) => {
            if (current) set(p);
          })
          .catch(failure);
      },
      q.q ? 90 : 0,
    );
    return () => {
      clearTimeout(timer);
      current = false;
    };
  }, [key]);
  return page;
}
let queue = Promise.resolve();
export function configure(patch: Partial<Prefs>) {
  queue = queue
    .then(async () => {
      const editing = "order" in patch || "hidden" in patch || "pins" in patch;
      const studio = editing ? await import("../studio/model") : null;
      const p = usePersonal.getState().prefs;
      const prefs = { ...(studio ? studio.effective(p, studio.current().layout) : p), ...patch };
      if (!valid(prefs)) throw "Check preferences";
      await call({ op: "configure", prefs });
      if (native) publish({ prefs });
      if (studio?.current().layout) studio.saveStudio({ layout: undefined });
    })
    .catch(failure);
  return queue;
}
export function activityId(a: Agenda) {
  return `${(a.kind === "due" ? "task-" : "event-") + a.kind}-${a.id}`;
}
export function lookup(id: string) {
  return usePersonal
    .getState()
    .agenda.find((a) => activityId(a) === id || id.endsWith(`alert-${a.id}`));
}
export async function openItem(id: string) {
  const item = await call<Item>({ op: "get", id });
  if (open(item.event ? "calendar" : "tasks")) edit(item);
}
export function publish(patch: Partial<State>) {
  const old = usePersonal.getState();
  usePersonal.setState(patch);
  if (preferencesWindow) return;
  const { prefs, agenda } = usePersonal.getState();
  for (const a of old.agenda)
    if (!prefs.compact || !agenda.some((v) => activityId(v) === activityId(a))) {
      engine.remove(activityId(a));
      engine.remove(`${a.kind === "due" ? "task" : "event"}-alert-${a.id}`);
    }
  if (!prefs.compact) return;
  for (const a of agenda) {
    const due = a.kind === "due",
      next = a.kind === "next";
    engine.present({
      id: activityId(a),
      title: `${due ? "Overdue" : next ? "Next" : "Now"} · ${a.title}`,
      priority: next ? 1 : 4,
      persistent: true,
      expires: Infinity,
      progress: 0,
    });
  }
}
export async function connectPersonal() {
  const off: (() => void)[] = [];
  try {
    if (native) {
      off.push(await listen<Agenda[]>("agenda", (e) => publish({ agenda: e.payload })));
      off.push(await listen("planner-changed", refresh));
      off.push(
        await listen<Prefs>("personal-prefs", (e) => {
          publish({ prefs: e.payload });
          refresh();
        }),
      );
      if (!preferencesWindow)
        off.push(
          await listen<string>(
            "quick-action",
            (e) => void import("./run").then((m) => m.run(e.payload)),
          ),
        );
    }
    if (import.meta.env.MODE !== "desktop")
      off.push((await import("../preview/personal")).connect());
    publish(await call<State>({ op: "init" }));
  } catch (e) {
    for (const f of off) f();
    throw e;
  }
  return () => {
    for (const f of off) f();
  };
}
