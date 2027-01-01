import defaults from "./defaults.json";
import ranges from "./ranges.json";

export type Settings = Omit<
  typeof defaults,
  "disabled" | "hidden" | "widgetSettings" | "bindings"
> & {
  disabled: string[];
  hidden: string[];
  bindings: Record<string, number>;
  widgetSettings: Record<string, { showDescription: boolean; glyph?: string }>;
};
export const initial: Settings = defaults;
export const choices = {
  initial: ["idle", "compact", "expanded"],
  material: ["solid", "metallic", "obsidian", "aurora", "titanium", "liquid", "frosted"],
  navigation: ["icons", "labels", "top"],
  compactStyle: ["standard", "wide", "dense"],
  gesture: ["single", "double"],
  theme: ["system", "dark", "light"],
  fullscreen: ["hide", "show"],
  shortcut: [
    "CommandOrControl+Shift+Space",
    "Alt+Shift+N",
    "CommandOrControl+Shift+J",
    "Alt+Shift+D",
  ],
};
export const visible = (s: Settings) =>
  s.order.filter((id) => !s.disabled.includes(id) && !s.hidden.includes(id));
export function validate(input: unknown): Settings {
  if (!input || typeof input !== "object") return initial;
  const raw = input as Record<string, unknown>;
  if (
    raw.version !== 5 &&
    raw.version !== 4 &&
    raw.version !== 3 &&
    raw.version !== 2 &&
    raw.version !== 1 &&
    raw.version !== undefined &&
    raw.version !== 0
  )
    return initial;
  const s = structuredClone(initial);
  for (const [k, v] of Object.entries(raw)) {
    if (!Object.hasOwn(s, k)) continue;
    if (typeof s[k as keyof Settings] === "boolean" && typeof v === "boolean")
      Object.assign(s, { [k]: v });
    if (Object.hasOwn(ranges, k) && typeof v === "number" && Number.isFinite(v)) {
      const [min, max] = ranges[k as keyof typeof ranges];
      Object.assign(s, { [k]: Math.max(min, Math.min(max, Math.round(v))) });
    }
    if (
      Object.hasOwn(choices, k) &&
      typeof v === "string" &&
      choices[k as keyof typeof choices].includes(v)
    )
      Object.assign(s, { [k]: v });
  }
  if (typeof raw.paint === "string" && /^#([0-3][\da-f]){3}$/i.test(raw.paint)) s.paint = raw.paint;
  if (typeof raw.accent === "string" && /^#[\da-f]{6}$/i.test(raw.accent)) s.accent = raw.accent;
  if (typeof raw.display === "string" && raw.display.length <= 120) s.display = raw.display;
  for (const key of ["order", "hidden", "disabled"] as const) {
    const list = raw[key];
    if (Array.isArray(list)) s[key] = [...new Set(list.filter((id) => initial.order.includes(id)))];
  }
  if (
    raw.version !== 5 &&
    raw.defaultWidget === "" &&
    !visible(s).length &&
    Array.isArray(raw.order)
  ) {
    for (const id of initial.order)
      if (!s.order.includes(id) && !s.disabled.includes(id)) s.disabled.push(id);
  }
  s.order = [...new Set([...s.order, ...initial.order])];
  if (typeof raw.studio === "string" && raw.studio.length <= 200000) s.studio = raw.studio;
  if (raw.bindings && typeof raw.bindings === "object")
    for (const [key, n] of Object.entries(raw.bindings)) {
      if (
        /^(flow|profile):[a-zA-Z0-9-]{1,50}$/.test(key) &&
        Number.isInteger(n) &&
        n >= 1 &&
        n <= 9 &&
        !Object.values(s.bindings).includes(n)
      )
        s.bindings[key] = n;
    }
  const options = raw.widgetSettings;
  for (const id of s.order) {
    const pref = options && typeof options === "object" ? Reflect.get(options, id) : undefined;
    if (typeof pref?.showDescription === "boolean")
      s.widgetSettings[id] = {
        showDescription: pref.showDescription,
        ...(typeof pref.glyph === "string" && /^[★◆●✿✓✦♫]$/.test(pref.glyph)
          ? { glyph: pref.glyph }
          : {}),
      };
  }
  if (typeof raw.defaultWidget === "string") s.defaultWidget = raw.defaultWidget;
  if (!visible(s).includes(s.defaultWidget)) s.defaultWidget = visible(s)[0] ?? "";
  return s;
}
