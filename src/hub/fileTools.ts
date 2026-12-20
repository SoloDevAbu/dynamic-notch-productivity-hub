import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import defaults from "./tools.json";
export type Options = typeof defaults;
export type Config = { options: Options; folder: string | null };
export type Input = { token: string; name: string; size: number; kind: string };
export const names = {
  audio: "Audio studio",
  joinAudio: "Merge audio",
  video: "Video studio",
  frame: "Extract frame",
  soundtrack: "Extract audio",
  convert: "Convert",
  resize: "Resize",
  compress: "Compress",
  strip: "Remove metadata",
  imagePdf: "Images to PDF",
  zip: "Create ZIP",
  extract: "Extract ZIP",
  gzip: "Create GZIP",
  gunzip: "Extract GZIP",
  merge: "Merge PDFs",
  split: "Split PDF",
  pages: "Extract pages",
  remove: "Remove pages",
  reorder: "Reorder pages",
  rotate: "Rotate pages",
  optimize: "Compress PDF",
};
export type Op = keyof typeof names;
export const mediaDefaults = {
  format: "mp4",
  gain: 0,
  normalize: false,
  rate: 48000,
  channels: 2,
  fade_in: 0,
  fade_out: 0,
  start: 0,
  seconds: 0,
  height: 0,
  fps: 0,
  rotate: 0,
  quality: 1,
  muted: false,
  hardware: false,
  lowPower: false,
};
export type Media = typeof mediaDefaults;
export type Plan = {
  media: Media;
  op: Op;
  options: Options;
  pages: string;
  degrees: number;
  every: number;
  selected: number[];
  separate: boolean;
};
export type Status = {
  id: string;
  op: Op;
  state: "running" | "queued" | "complete" | "cancelled" | "storage" | "failed";
  percent: number;
  done: number;
  total: number;
  failed: number;
};
export type Results = {
  total: number;
  items: {
    source: string;
    name?: string;
    kind?: string;
    added?: boolean;
    error?: string;
    before: number;
    after: number;
  }[];
};
export type Info = {
  streams?: {
    codec_name: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
    sample_rate?: string;
    channels?: number;
  }[];
  duration?: number;
  format?: string;
  width: number;
  height: number;
  orientation: number;
  exif: boolean;
  gps: boolean;
  pages?: number;
  count?: number;
  unpacked: number;
  list?: { name: string; size: number; index: number; dir: boolean }[];
};
export function actions(files: Input[]) {
  const all = (kind: string) => files.length > 0 && files.every((i) => i.kind === kind);
  const ops: Op[] = [];
  if (all("audio")) {
    ops.push("audio");
    if (files.length >= 2 && files.length <= 16) ops.push("joinAudio");
  }
  if (all("video")) ops.push("video", "frame", "soundtrack");
  if (all("image")) ops.push("convert", "resize", "compress", "strip", "imagePdf");
  if (all("pdf")) {
    if (files.length > 1) ops.push("merge");
    ops.push("split", "pages", "remove", "reorder", "rotate", "optimize");
  }
  if (all("zip")) ops.push("extract");
  if (all("gz")) ops.push("gunzip");
  ops.push("zip");
  if (!files.some((i) => i.kind === "folder")) ops.push("gzip");
  return ops;
}
export type Request =
  | { op: "exportSettings"; body: string }
  | { op: "preferences" | "jobs" | "directory" }
  | { op: "configure"; options: Options }
  | { op: "inputs"; ids?: string[]; folders: boolean }
  | { op: "inspect"; token: string; offset: number }
  | { op: "thumbnail"; token: string }
  | { op: "start"; plan: Plan; tokens: string[]; choose: boolean }
  | { op: "chain"; job: string; plan: Plan }
  | { op: "results"; job: string; offset: number }
  | { op: "cancel" | "retry" | "dismiss"; job: string }
  | { op: "output"; job: string; index: number; action: string };
export async function call<T = void>(request: Request): Promise<T> {
  if (import.meta.env.MODE !== "desktop")
    return (await import("../preview/tools")).simulate(request) as T;
  return invoke<T>("file_tools", { request });
}
export async function listenReady<T>(name: string, fn: (value: T) => void) {
  if (import.meta.env.MODE === "desktop") return listen<T>(name, (e) => fn(e.payload));
  return subscribe(name, fn);
}
export function subscribe<T>(name: string, fn: (value: T) => void) {
  if (import.meta.env.MODE === "desktop") {
    const off = listen<T>(name, (e) => fn(e.payload));
    return () => void off.then((stop) => stop());
  }
  const handle = (e: Event) => fn((e as CustomEvent).detail);
  window.addEventListener(name, handle);
  return () => window.removeEventListener(name, handle);
}
export const active = (j: Status) => ["running", "queued"].includes(j.state);
export const draft = (options: Options, op: Op): Plan => ({
  op,
  media: {
    ...mediaDefaults,
    format: ["soundtrack", "audio", "joinAudio"].includes(op) ? "m4a" : "mp4",
  },
  options:
    op === "compress" && !["jpeg", "webp", "png"].includes(options.format)
      ? { ...options, format: "jpeg" }
      : options,
  pages: "",
  degrees: 90,
  every: 1,
  selected: [],
  separate: false,
});
export const useTools = create(() => ({
  files: [] as Input[],
  plan: draft(defaults, "convert"),
  view: "home",
  choose: false,
  jobs: [] as Status[],
  error: "",
  busy: false,
}));
