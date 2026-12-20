import { create } from "zustand";
import { engine, useHub } from "../engine/state";
import { request, useData, refresh, failure } from "../hub/api";
import {
  call,
  listenReady,
  active,
  draft,
  type Input,
  type Status,
  type Config,
  type Op,
} from "../hub/fileTools";
import { call as planner, blank, open, usePersonal } from "../personal/api";
import { call as live } from "../live/api";
import { utility, useUtils, active as timed, type Timer, timerState } from "../utilities/api";
import { type Flow, type Step, validFlow, steps, input, current, templates } from "./model";

export const useRun = create(() => ({
  pending: null as Flow | null,
  message: "",
  busy: false,
  armed: "",
  job: "",
}));
const set = useRun.setState;
let cancelled = false;
export function cancel() {
  cancelled = true;
  const job = useRun.getState().job;
  if (job) void call({ op: "cancel", job }).catch(failure);
  useData.setState({ onDrop: null });
  set({ pending: null, armed: "", message: "Cancelled" });
}
function check() {
  if (cancelled) throw Error("Cancelled");
}
async function waitFor(job: string) {
  let finish!: (s: Status) => void;
  const completed = new Promise<Status>((resolve) => {
    finish = resolve;
  });
  const done = (s: Status) => {
    if (s.id === job && !active(s)) finish(s);
  };
  // Wait for native listener registration before checking a fast job's state.
  const stop = await listenReady<Status>("tools-status", done);
  try {
    const row = (await call<Status[]>({ op: "jobs" })).find((s) => s.id === job);
    if (!row) throw Error("Job expired");
    done(row);
    const status = await completed;
    if (status.state !== "complete")
      throw Error(status.state === "cancelled" ? "Cancelled" : "Check file job results");
  } finally {
    stop();
  }
}
async function action({ op, value }: Step) {
  switch (op) {
    case "note":
      await request({
        op: "save",
        title: value,
        body: "",
        markdown: false,
        id: crypto.randomUUID(),
      });
      refresh();
      break;
    case "reminder":
      await planner({ op: "save", item: { ...blank(false), title: value } });
      break;
    case "quiet":
      await live({ op: "configure", patch: { dnd: true } });
      break;
    case "launch":
      await utility({ op: "launch", action: "open", id: value });
      break;
    case "focus":
      if (timed(useUtils.getState().timer)) throw Error("Finish the current timer first");
      await utility({ op: "timer", action: "select", mode: "pomodoro" });
      timerState(await utility<Timer>({ op: "timer", action: "start" }));
      break;
    default:
      throw Error("Invalid step");
  }
}
export async function sequence(flow: Flow, apply: (step: Step, i: number) => Promise<void>) {
  if (!validFlow(flow)) throw Error("Incompatible workflow");
  for (const [i, s] of flow.steps.entries()) await apply(s, i);
}
export function history(): string[] {
  try {
    return JSON.parse(localStorage.getItem("workflow-history") || "[]");
  } catch {
    return [];
  }
}
export function arm(f: Flow) {
  if (useRun.getState().busy) return;
  const expires = Date.now() + 60000;
  set({ pending: null, armed: f.id, message: "Drop files onto the notch" });
  useData.setState({
    onDrop: (ids) => {
      set({ armed: "" });
      if (Date.now() > expires || useHub.getState().widget !== "actions") {
        set({ message: "Drop expired" });
        return;
      }
      void execute(f, ids);
    },
  });
}
export async function execute(f: Flow, ids?: string[], approved = false) {
  if (useRun.getState().busy) return;
  useData.setState({ onDrop: null });
  if (!approved && f.steps.some((s) => ["focus", "quiet", "launch"].includes(s.op))) {
    set({ pending: f, message: "", armed: "" });
    return;
  }
  set({ pending: null, busy: true, armed: "", message: "Starting…" });
  cancelled = false;
  let job = "",
    message = "Completed";
  const activity = "quick-workflow";
  try {
    if (!validFlow(f)) throw Error("Invalid workflow");
    const kind = input(f.steps[0].op);
    let files: Input[] = [];
    if (kind) {
      files = (await call<Input[]>({ op: "inputs", ids, folders: false })) || [];
      if (!files.length) throw Error("Cancelled");
      if (files.length > 100 || (kind !== "any" && files.some((x) => x.kind !== kind)))
        throw Error("Choose up to 100 compatible files");
    }
    await sequence(f, async (s, i) => {
      check();
      const title = `${i + 1} / ${f.steps.length} · ${steps[s.op]}`;
      set({ message: title });
      engine.present({
        id: activity,
        title,
        persistent: true,
        expires: Infinity,
        priority: 2,
        progress: (i * 100) / f.steps.length,
      });
      if (input(s.op)) {
        const { options } = await call<Config>({ op: "preferences" });
        check();
        const plan = draft(
          { ...options, shelf: f.steps[i + 1]?.op === "shelf", notify: false, beside: true },
          s.op as Op,
        );
        if (s.op === "resize")
          Object.assign(plan.options, { resize: "fit", width: +s.value, height: +s.value });
        if (s.op === "convert") plan.options.format = s.value;
        if (s.op === "compress")
          Object.assign(plan.options, {
            format: f.steps[i - 1]?.op === "convert" ? f.steps[i - 1].value : "jpeg",
            quality: +s.value,
          });
        if (s.op === "audio" || s.op === "video") plan.media.format = s.value;
        const j: Status = await call<Status>(
          job
            ? { op: "chain", job, plan }
            : { op: "start", tokens: files.map((x) => x.token), plan, choose: false },
        );
        job = j.id;
        set({ job });
        if (cancelled) cancel();
        await waitFor(job);
        set({ job: "" });
      } else if (s.op === "reveal") await call({ op: "output", job, index: 0, action: "reveal" });
      else if (s.op === "shelf") {
        for (let offset = 0; offset < files.length; offset += 30) {
          const r = await call<{ items: { added: boolean }[]; total: number }>({
            op: "results",
            job,
            offset,
          });
          if (r.items.some((x) => !x.added)) throw Error("Output saved · shelf unavailable");
          if (offset + 30 >= r.total) break;
        }
      } else await action(s);
    });
    check();
  } catch (e) {
    message = cancelled ? "Cancelled" : e instanceof Error ? e.message : "Step failed";
  } finally {
    engine.remove(activity);
    set({ busy: false, message, job: "" });
    try {
      localStorage.setItem(
        "workflow-history",
        JSON.stringify(
          [`${new Date().toLocaleString()} · ${f.name} · ${message}`, ...history()].slice(0, 30),
        ),
      );
    } catch {
      /* unavailable storage */
    }
    engine.present({
      id: "quick-result",
      title: message,
      priority: 3,
      progress: 100,
      expires: Date.now() + 3200,
    });
  }
}
export async function activate(key: string) {
  if (key.startsWith("profile:")) return (await import("./profiles")).switchProfile(key.slice(8));
  const f = [...current().flows, ...templates].find((v) => `flow:${v.id}` === key);
  if (f && open("actions")) {
    usePersonal.setState({ actionTab: "flows" });
    await execute(f);
  }
}
