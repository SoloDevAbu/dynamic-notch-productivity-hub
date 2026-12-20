const permissions = {
  clock: "time",
  countdown: "time",
  quotes: "text",
  system: "metrics",
  shortcuts: "actions",
};
export interface Manifest {
  schema: 1;
  hub: 2;
  id: string;
  name: string;
  kind: keyof typeof permissions;
  permission: string;
  items: string[];
}
export interface Addon {
  manifest: Manifest;
  enabled: boolean;
}
const actions = [
  "note",
  "reminder",
  "calendar",
  "tools",
  "shelf",
  "launcher",
  "downloads",
  "clipboard",
];
export function validatePackage(raw: unknown): Manifest {
  const m = raw as Manifest;
  const invalid = () => {
    throw Error("Invalid or incompatible widget package");
  };
  if (
    !m ||
    typeof m !== "object" ||
    Object.keys(m).sort().join(",") !== "hub,id,items,kind,name,permission,schema" ||
    m.schema !== 1 ||
    m.hub !== 2 ||
    typeof m.id !== "string" ||
    !/^[a-z][a-z0-9-]{0,30}$/.test(m.id) ||
    typeof m.name !== "string" ||
    !m.name.trim() ||
    m.name.length > 36 ||
    /[<>\p{Cc}]/u.test(m.name) ||
    typeof m.kind !== "string" ||
    !Object.hasOwn(permissions, m.kind) ||
    m.permission !== permissions[m.kind] ||
    !Array.isArray(m.items) ||
    !m.items.length ||
    m.items.length > 12 ||
    new Set(m.items).size !== m.items.length
  )
    invalid();
  for (const v of m.items) {
    if (
      typeof v !== "string" ||
      !v.trim() ||
      v.length > 180 ||
      /[<>\p{Cc}]/u.test(v) ||
      v.includes("..") ||
      v.includes("://")
    )
      invalid();
    if (
      m.kind === "system" &&
      !["cpu", "memory", "network", "battery", "disk", "temperature", "gpu"].includes(v)
    )
      invalid();
    if (m.kind === "shortcuts" && !actions.includes(v)) invalid();
    if (m.kind === "clock") {
      new Intl.DateTimeFormat("en", { timeZone: v });
    }
    if (
      m.kind === "countdown" &&
      (m.items.length !== 1 ||
        !/^\d{4}-\d\d-\d\d$/.test(v) ||
        new Date(v).toISOString().slice(0, 10) !== v)
    )
      invalid();
  }
  return m;
}
export function install(rows: Addon[], manifest: Manifest) {
  validatePackage(manifest);
  if (rows.length >= 16 || rows.some((v) => v.manifest.id === manifest.id))
    throw Error("Remove the existing widget or free a slot");
  return [...rows, { manifest, enabled: false }];
}
let last: string | undefined;
let map = new Map<string, Manifest>();
export function extensions(raw: string) {
  if (last === raw) return map;
  map = new Map();
  last = raw;
  if (raw)
    try {
      const rows = JSON.parse(raw)?.addons;
      if (Array.isArray(rows))
        for (const v of rows.slice(0, 16)) {
          try {
            if (v.enabled === true) {
              const m = validatePackage(v.manifest);
              map.set(`ext:${m.id}`, m);
            }
          } catch {
            /* quarantine invalid entry */
          }
        }
    } catch {
      /* retain built-ins */
    }
  return map;
}
