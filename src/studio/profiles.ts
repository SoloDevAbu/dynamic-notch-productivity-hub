import { commit } from "../engine/bridge";
import { useHub } from "../engine/state";
import { initial, validate, type Settings } from "../settings/model";
import { usePersonal, call as personal, valid } from "../personal/api";
import { useLive, call as live } from "../live/api";
import { effective, current, type Profile, type Studio } from "./model";
import quickDefaults from "../personal/defaults.json";
export const builtin = ["Personal", "Work", "Focus", "Creative", "Minimal"];
export const surface = [
  "material",
  "paint",
  "navigation",
  "compactStyle",
  "gesture",
  "order",
  "defaultWidget",
  "hidden",
  "disabled",
  "widgetSettings",
  "radius",
  "width",
  "height",
  "panelWidth",
  "panelHeight",
  "accent",
  "speed",
  "intensity",
  "theme",
  "reduced",
  "offsetX",
  "offsetY",
  "hover",
  "click",
  "hoverDelay",
  "autoCollapse",
  "collapseDelay",
  "pinned",
] as const;
export const shellPart = (s: Settings) =>
  Object.fromEntries(surface.map((k) => [k, s[k]])) as Partial<Settings>;
export const onlyKeys = (b: Settings["bindings"], prefix: string) =>
  Object.fromEntries(Object.entries(b).filter(([k]) => k.startsWith(prefix)));
export function capture(id: string, name: string): Profile {
  const s = useHub.getState().settings,
    { order, pins, hidden, compact, notify } = effective(
      usePersonal.getState().prefs,
      current().layout,
    ),
    { dnd, labels, indicators } = useLive.getState().prefs;
  return {
    id,
    name,
    shell: shellPart(s),
    bindings: onlyKeys(s.bindings, "flow:"),
    quick: { order, pins, hidden, compact, notify },
    live: { dnd, labels, indicators },
  };
}
export function presets(): Profile[] {
  return builtin.map((name, i) => {
    const first = ["shelf", "calendar", "focus", "tools", "notes"][i],
      order = [first, ...initial.order.filter((k) => k !== first)];
    const hidden =
      i === 4
        ? order.filter((k) => !["notes", "focus", "actions", "shelf"].includes(k))
        : i === 2
          ? ["media", "downloads", "system"]
          : [];
    return {
      id: name,
      name,
      shell: shellPart({
        ...initial,
        order,
        hidden,
        defaultWidget: first,
        accent: ["#b5a2ff", "#91cbff", "#8ae8be", "#fbb689", "#d2d2d4"][i],
        intensity: i === 4 ? 0 : 50,
      }),
      bindings: {},
      quick: {
        order: quickDefaults.order,
        pins: i === 2 ? ["focus", "dnd"] : quickDefaults.pins,
        hidden: [],
        compact: i !== 4,
        notify: i !== 2,
      },
      live: { dnd: i === 2, labels: i !== 4, indicators: i === 4 ? 1 : 3 },
    };
  });
}
export function profiles(s: Studio) {
  const list = s.profiles ?? [];
  return [
    ...presets().map((v) => list.find((p) => p.id === v.id) ?? v),
    ...list.filter((v) => !builtin.includes(v.id)),
  ];
}
export function planSwitch(s: Studio, before: Profile, id: string) {
  const list = profiles(s);
  const target = list.find((p) => p.id === id);
  if (!target) throw Error("Unknown profile");
  return {
    target,
    next: {
      ...s,
      layout: undefined,
      profiles: list.map((p) => (p.id === before.id ? before : p)),
      active: id,
    },
  };
}
let busy = false;
export async function switchProfile(id: string) {
  const s = current(),
    active = s.active ?? "Personal";
  if (id === active || busy) return;
  const prev = capture(active, profiles(s).find((p) => p.id === active)?.name ?? active);
  const { target: t, next } = planSwitch(s, prev, id);
  const p = usePersonal.getState().prefs;
  const order = [
    ...t.quick.order.filter((k) => p.order.includes(k)),
    ...p.order.filter((k) => !t.quick.order.includes(k)),
  ];
  const prefs = {
    ...p,
    ...t.quick,
    order,
    pins: t.quick.pins.filter((k) => order.includes(k)),
    hidden: t.quick.hidden.filter((k) => order.includes(k)),
  };
  const settings = useHub.getState().settings;
  const bindings = {
    ...onlyKeys(settings.bindings, "profile:"),
    ...Object.fromEntries(
      Object.entries(t.bindings).filter(([k]) => s.flows.some((f) => `flow:${f.id}` === k)),
    ),
  };
  const studio = JSON.stringify(next);
  if (
    !valid(prefs) ||
    new Set(Object.values(bindings)).size !== Object.keys(bindings).length ||
    new TextEncoder().encode(studio).length > 200000
  )
    throw Error("Check profile and shortcut conflicts");
  busy = true;
  try {
    await personal({ op: "configure", prefs });
    await live({ op: "configure", patch: t.live });
    await commit({ ...shellPart(validate({ ...settings, ...t.shell })), studio, bindings });
  } catch (e) {
    await personal({ op: "configure", prefs: p });
    await live({ op: "configure", patch: prev.live });
    throw e;
  } finally {
    busy = false;
  }
}
