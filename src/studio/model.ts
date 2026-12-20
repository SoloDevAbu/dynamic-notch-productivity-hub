import { validatePackage } from "./packages";
import type { Settings } from "../settings/model";
import { change } from "../engine/bridge";
import { useHub } from "../engine/state";
export const steps = {
  resize: "Resize to fit",
  convert: "Convert image",
  compress: "Compress image",
  zip: "Create ZIP",
  soundtrack: "Extract audio",
  audio: "Convert audio",
  video: "Convert video",
  shelf: "Add to shelf",
  reveal: "Reveal output",
  note: "Create note",
  reminder: "Create reminder",
  focus: "Start focus",
  quiet: "Enable Do Not Disturb",
  launch: "Open launcher item",
};
export type Step = { op: keyof typeof steps; value: string };
export type Flow = { id: string; name: string; steps: Step[] };
export type Profile = {
  id: string;
  name: string;
  shell: Partial<Settings>;
  bindings: Settings["bindings"];
  quick: { order: string[]; pins: string[]; hidden: string[]; compact: boolean; notify: boolean };
  live: { dnd: boolean; labels: boolean; indicators: number };
};
export type Layout = Pick<Profile["quick"], "order" | "pins" | "hidden">;
export type Studio = {
  version: 1;
  layout?: Layout;
  addons?: import("./packages").Addon[];
  flows: Flow[];
  profiles?: Profile[];
  active?: string;
  screens?: Record<string, Partial<Settings>>;
};
export const empty: Studio = { version: 1, flows: [] };
export const choices: Partial<Record<Step["op"], string[]>> = {
  resize: ["640", "1280", "1920", "3840"],
  convert: ["webp", "png", "jpeg"],
  compress: ["70", "80", "90"],
  audio: ["flac", "wav", "m4a", "aac"],
  video: ["mp4", "mov", "mkv", "avi", "gif"],
};
export function step(op: Step["op"]): Step {
  return { op, value: choices[op]?.[0] ?? (op === "note" || op === "reminder" ? "New idea" : "") };
}
export const templates: Flow[] = [
  ["Web images", "resize", "convert", "compress", "shelf"],
  ["Archive & reveal", "compress", "zip", "reveal"],
  ["Deep work", "focus", "quiet"],
  ["Capture & focus", "note", "reminder", "focus"],
  ["Audio to shelf", "soundtrack", "audio", "shelf"],
].map(([name, ...ops], i) => ({
  name,
  id: `template-${i}`,
  steps: ops.map((op) => step(op as Step["op"])),
}));
export function input(op: Step["op"]) {
  if (["resize", "convert", "compress"].includes(op)) return "image";
  if (["soundtrack", "video"].includes(op)) return "video";
  if (op === "audio") return "audio";
  if (op === "zip") return "any";
  return "";
}
export const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const label = (v: unknown, max = 60): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= max && !/[\p{Cc}]/u.test(v);
export function validFlow(f: Flow) {
  if (
    !object(f) ||
    !label(f.name) ||
    typeof f.id !== "string" ||
    !/^[a-zA-Z0-9-]{1,50}$/.test(f.id) ||
    !Array.isArray(f.steps) ||
    !f.steps.length ||
    f.steps.length > 12
  )
    return false;
  let kind = "";
  for (const [i, s] of f.steps.entries()) {
    if (
      !object(s) ||
      typeof s.op !== "string" ||
      !Object.hasOwn(steps, s.op) ||
      typeof s.value !== "string"
    )
      return false;
    const op = s.op as Step["op"],
      list = choices[op];
    if (
      list
        ? !list.includes(s.value)
        : ["note", "reminder", "launch"].includes(op)
          ? !label(s.value, 256)
          : s.value !== ""
    )
      return false;
    const required = input(op);
    if (required) {
      if (i > 0 && (!kind || (required !== "any" && required !== kind))) return false;
      kind =
        op === "soundtrack"
          ? "audio"
          : op === "zip"
            ? "zip"
            : op === "video" && s.value === "gif"
              ? "image"
              : required;
    } else if (["reveal", "shelf"].includes(op)) {
      if (!kind || i !== f.steps.length - 1) return false;
    } else if (kind) return false;
  }
  return true;
}
function isLayout(v: unknown) {
  return (
    object(v) &&
    [v.order, v.pins, v.hidden].every(
      (a) => Array.isArray(a) && a.every((k) => typeof k === "string"),
    )
  );
}
export function validStudio(s: Studio) {
  return (
    object(s) &&
    (s.layout === undefined || isLayout(s.layout)) &&
    (s.screens === undefined || object(s.screens)) &&
    (!s.active || label(s.active)) &&
    (!s.profiles ||
      (Array.isArray(s.profiles) &&
        s.profiles.length <= 25 &&
        s.profiles.every(
          (v) =>
            object(v) &&
            label(v.id) &&
            label(v.name) &&
            object(v.shell) &&
            object(v.bindings) &&
            isLayout(v.quick) &&
            object(v.live),
        ))) &&
    s.version === 1 &&
    Array.isArray(s.flows) &&
    s.flows.length <= 40 &&
    s.flows.every(validFlow) &&
    new Set(s.flows.map((f) => f.id)).size === s.flows.length
  );
}
let cache: string | undefined,
  parsed = empty;
export function readStudio(raw: string) {
  if (cache !== raw) {
    cache = raw;
    try {
      const s = JSON.parse(raw || "null");
      if (object(s) && s.addons !== undefined) {
        s.addons = Array.isArray(s.addons)
          ? s.addons.slice(0, 16).filter((v) => {
              try {
                return typeof v.enabled === "boolean" && !!validatePackage(v.manifest);
              } catch {
                return false;
              }
            })
          : [];
      }
      parsed = validStudio(s as Studio) ? (s as Studio) : empty;
    } catch {
      parsed = empty;
    }
  }
  return parsed;
}
export function useStudio() {
  return useHub((s) => readStudio(s.settings.studio));
}
export const current = () => readStudio(useHub.getState().settings.studio);
export function saveStudio(patch: Partial<Studio>, changes: Partial<Settings> = {}) {
  const s = { ...current(), ...patch },
    studio = JSON.stringify(s);
  if (!validStudio(s) || new TextEncoder().encode(studio).length > 200000)
    throw Error("Check studio settings or free some space");
  change({ ...changes, studio });
}
export function bind(id: string, n: number) {
  const bindings = { ...useHub.getState().settings.bindings };
  delete bindings[id];
  if (n) bindings[id] = n;
  change({ bindings });
}

export function effective<T extends Layout>(p: T, layout?: Layout) {
  if (!layout) return p;
  return {
    ...p,
    order: [
      ...layout.order.filter((k) => p.order.includes(k)),
      ...p.order.filter((k) => !layout.order.includes(k)),
    ],
    pins: layout.pins.filter((k) => p.order.includes(k)),
    hidden: layout.hidden.filter((k) => p.order.includes(k)),
  };
}
