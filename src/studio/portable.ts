import { initial, validate, type Settings } from "../settings/model";
import {
  type Studio,
  type Layout,
  type Flow,
  type Profile,
  object,
  label,
  validFlow,
  validStudio,
} from "./model";
import { type Manifest, validatePackage } from "./packages";
import { surface, profiles } from "./profiles";
import actions from "../personal/defaults.json";

export const sections = [
  "application",
  "theme",
  "widgets",
  "profiles",
  "quickActions",
  "workflows",
  "extensions",
] as const;
export type Section = (typeof sections)[number];
export type Portable = {
  version: 2;
  application?: Partial<Settings>;
  theme?: Partial<Settings>;
  widgets?: Partial<Settings>;
  profiles?: Profile[];
  quickActions?: Layout;
  workflows?: Flow[];
  extensions?: Manifest[];
};
const theme = [
  "material",
  "paint",
  "accent",
  "theme",
  "navigation",
  "compactStyle",
  "speed",
  "intensity",
  "reduced",
  "radius",
];
const widgets = ["order", "disabled", "hidden", "widgetSettings", "defaultWidget"];
const application = surface.filter((k) => !theme.includes(k) && !widgets.includes(k));
const groups = { application, theme, widgets };
function requireValid(value: unknown): asserts value {
  if (!value) throw Error("Unsupported or invalid configuration");
}
function fields(value: unknown, allowed: readonly string[]) {
  requireValid(object(value) && Object.keys(value).every((k) => allowed.includes(k)));
}
function shell(value: Partial<Settings>, allowed: readonly string[]) {
  fields(value, allowed);
  const normalized = validate({ ...initial, ...value });
  for (const k of Object.keys(value) as (keyof Settings)[])
    requireValid(JSON.stringify(value[k]) === JSON.stringify(normalized[k]));
}
function layout(p: Layout): Layout {
  const local = (a: string[]) => a.filter((v) => actions.order.includes(v));
  return { order: local(p.order), pins: local(p.pins), hidden: local(p.hidden) };
}
function checkLayout(p: Layout) {
  fields(p, ["order", "pins", "hidden", "compact", "notify"]);
  for (const a of [p.order, p.pins, p.hidden])
    requireValid(
      Array.isArray(a) && a.every((v) => actions.order.includes(v)) && a.length === new Set(a).size,
    );
  requireValid(p.order.length === actions.order.length);
}
function unique<T extends { id: string }>(a: T[], limit: number) {
  requireValid(
    Array.isArray(a) &&
      a.length <= limit &&
      a.every((v) => v && typeof v.id === "string" && /^[a-zA-Z0-9-]{1,50}$/.test(v.id)) &&
      new Set(a.map((v) => v.id)).size === a.length,
  );
}
export function pack(s: Studio, profile: Profile, selected: Section[]): Portable {
  const out: Portable = { version: 2 };
  for (const key of selected) {
    if (key === "profiles") {
      const list = (s.profiles ?? []).filter((v) => v.id !== profile.id);
      out.profiles = [...list, profile].map((p) => ({
        ...p,
        bindings: {},
        quick: { ...layout(p.quick), compact: p.quick.compact, notify: p.quick.notify },
      }));
    } else if (key === "quickActions") out.quickActions = layout(profile.quick);
    else if (key === "extensions") out.extensions = (s.addons ?? []).map((a) => a.manifest);
    else if (key === "workflows")
      out.workflows = s.flows
        .filter((f) => !f.steps.some((s) => s.op === "launch"))
        .map((f) => ({
          ...f,
          steps: f.steps.map((s) =>
            ["note", "reminder"].includes(s.op) ? { ...s, value: "New idea" } : s,
          ),
        }));
    else
      out[key] = Object.fromEntries(
        Object.entries(profile.shell).filter(([k]) => groups[key].includes(k as never)),
      );
  }
  return out;
}
export function parse(raw: string): Portable {
  requireValid(new TextEncoder().encode(raw).length <= 200000);
  const data = JSON.parse(raw);
  // v1 transported only a subset of the shell.
  if (data?.version === 1) {
    fields(data, ["version", "settings"]);
    shell(data.settings, surface);
    return pack({ version: 1, flows: [] }, { shell: data.settings } as Profile, [
      "application",
      "theme",
      "widgets",
    ]);
  }
  fields(data, ["version", ...sections]);
  const p = data as Portable;
  requireValid(p.version === 2 && Object.keys(p).length > 1);
  for (const key of ["application", "theme", "widgets"] as const)
    if (key in p) shell(p[key] as Settings, groups[key]);
  if ("quickActions" in p) {
    requireValid(p.quickActions);
    checkLayout(p.quickActions);
    fields(p.quickActions, ["order", "pins", "hidden"]);
  }
  if ("workflows" in p) {
    requireValid(p.workflows);
    unique(p.workflows, 40);
    for (const f of p.workflows) {
      fields(f, ["name", "id", "steps"]);
      requireValid(validFlow(f) && !f.id.startsWith("template-"));
      for (const s of f.steps) {
        fields(s, ["op", "value"]);
        requireValid(s.op !== "launch");
      }
    }
  }
  if ("profiles" in p) {
    requireValid(p.profiles);
    unique(p.profiles, 25);
    for (const v of p.profiles) {
      fields(v, ["id", "name", "bindings", "shell", "quick", "live"]);
      fields(v.bindings, []);
      shell(v.shell, surface);
      checkLayout(v.quick);
      fields(v.live, ["labels", "dnd", "indicators"]);
      requireValid(
        label(v.name) &&
          typeof v.quick.compact === "boolean" &&
          typeof v.quick.notify === "boolean" &&
          typeof v.live.labels === "boolean" &&
          typeof v.live.dnd === "boolean" &&
          [1, 2, 3, 4, 5].includes(v.live.indicators),
      );
    }
  }
  if ("extensions" in p) {
    requireValid(p.extensions);
    unique(p.extensions, 16);
    for (const m of p.extensions) validatePackage(m);
  }
  return p;
}
export function merge(p: Portable, studio: Studio, settings: Settings, replace: boolean) {
  const next = { ...studio };
  const imported = new Set<string>();
  function mix<T>(a: T[], b: T[], key: (v: T) => string, max: number) {
    const values = new Map(a.map((v) => [key(v), v]));
    for (const v of b) if (replace || !values.has(key(v))) values.set(key(v), v);
    requireValid(values.size <= max);
    return [...values.values()];
  }
  if (p.profiles) {
    const active = studio.active ?? "Personal";
    // An imported snapshot must never replace the running profile implicitly.
    const incoming = p.profiles.map((v) =>
      v.id === active
        ? { ...v, id: crypto.randomUUID(), name: `${v.name.slice(0, 48)} (import)` }
        : v,
    );
    next.profiles = mix(profiles(studio), incoming, (v) => v.id, 25);
    for (const profile of next.profiles)
      if (incoming.includes(profile)) imported.add(`profile:${profile.id}`);
  }
  if (p.quickActions) next.layout = p.quickActions;
  if (p.extensions)
    next.addons = mix(
      studio.addons ?? [],
      p.extensions.map((manifest) => ({ manifest, enabled: false })),
      (v) => v.manifest.id,
      16,
    );
  if (p.workflows) {
    next.flows = mix(studio.flows, p.workflows, (v) => v.id, 40);
  }
  for (const f of next.flows) if (p.workflows?.includes(f)) imported.add(`flow:${f.id}`);
  const strip = (b: Settings["bindings"]) =>
    Object.fromEntries(Object.entries(b).filter(([k]) => !imported.has(k)));
  const bindings = strip(settings.bindings);
  if (next.profiles)
    next.profiles = next.profiles.map((v) => ({ ...v, bindings: strip(v.bindings) }));
  const encoded = JSON.stringify(next);
  requireValid(validStudio(next) && new TextEncoder().encode(encoded).length <= 200000);
  const merged = { ...p.application, ...p.theme, ...p.widgets, studio: encoded, bindings };
  for (const k of ["media", "downloads", "system"]) {
    if (
      (settings.disabled.includes(k) && !(merged.disabled ?? settings.disabled).includes(k)) ||
      (k !== "system" &&
        settings.hidden.includes(k) &&
        !(merged.hidden ?? settings.hidden).includes(k))
    ) {
      throw Error("Review hidden integrations before importing widget settings");
    }
  }
  return merged;
}
