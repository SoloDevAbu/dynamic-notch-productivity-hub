import { it, expect } from "vitest";
import { validFlow, templates, step, type Step } from "./model";
import { sequence } from "./runner";
it("bounds typed pipelines and stops on failure", async () => {
  for (const v of templates) expect(validFlow(v)).toBe(true);
  const f = templates[0];
  for (const steps of [
    [],
    [step("shelf")],
    [step("resize"), step("audio")],
    Array(13).fill(step("note")),
    [{ op: "shell", value: "open" }],
    [step("quiet"), step("zip")],
    [{ op: "video", value: "../../out" }],
  ]) {
    expect(validFlow({ ...f, steps: steps as Step[] })).toBe(false);
  }
  const log: string[] = [];
  await expect(
    sequence(f, async (s, i) => {
      log.push(s.op);
      if (i === 1) throw Error("stop");
    }),
  ).rejects.toThrow("stop");
  expect(log).toEqual(["resize", "convert"]);
});
import { extensions, validatePackage, install } from "./packages";
import clock from "../../examples/widgets/clock.json";
it("quarantines broken packages and requires explicit permission", () => {
  const m = validatePackage(clock);
  for (const bad of [
    { schema: 0 },
    { hub: 3 },
    { permission: "files" },
    { script: "x" },
    { items: ["../x"] },
    { items: ["https://host"] },
    { id: "../x" },
    { kind: "__proto__" },
  ])
    expect(() => validatePackage({ ...m, ...bad })).toThrow();
  const rows = install([], m);
  expect(() => install(rows, m)).toThrow();
  expect(extensions(JSON.stringify({ addons: rows })).size).toBe(0);
  expect(extensions(JSON.stringify({ addons: [{ enabled: true, manifest: m }, {}] })).size).toBe(1);
});
import { merge, pack, parse } from "./portable";
import { capture } from "./profiles";
import { initial } from "../settings/model";
it("configuration migration, permissions, IDs and redaction", () => {
  const f = {
    id: "a",
    name: "Daily",
    steps: [{ op: "note" as const, value: "Private clipboard" }],
  };
  const s = {
    version: 1 as const,
    flows: [f],
    addons: [{ manifest: validatePackage(clock), enabled: true }],
  };
  const raw = JSON.stringify(
    pack(s, capture("Personal", "Personal"), [
      "application",
      "theme",
      "widgets",
      "quickActions",
      "workflows",
      "extensions",
      "profiles",
    ]),
  );
  expect(raw).not.toContain("Private clipboard");
  const cfg = parse(raw);
  const output = merge(cfg, s, { ...initial, bindings: { "flow:a": 1 } }, true);
  expect(output.bindings).toEqual({});
  expect(JSON.parse(output.studio).addons[0].enabled).toBe(false);
  expect(parse('{"version":1,"settings":{"width":191}}').application?.width).toBe(191);
  for (const v of [
    { version: 9 },
    { version: 2, application: { startup: true } },
    { version: 2, workflows: [{ ...f, steps: [step("launch")] }] },
    { version: 2, extensions: [{ ...clock, enabled: true }] },
    { version: 2, profiles: [{ ...cfg.profiles?.[0], quick: { external: true } }] },
  ])
    expect(() => parse(JSON.stringify(v))).toThrow();
});

it("imports cannot inherit profile shortcuts or wake suppressed integrations", () => {
  const studio = { version: 1 as const, flows: [] };
  const prefs = { ...initial, bindings: { "profile:Work": 3 } };
  const incoming = {
    version: 2 as const,
    profiles: [{ ...capture("Work", "Work"), bindings: {} }],
  };
  expect(merge(incoming, studio, prefs, true).bindings).toEqual({});
  expect(merge(incoming, studio, prefs, false).bindings).toEqual(prefs.bindings);
  expect(() =>
    merge({ version: 2, widgets: { hidden: [] } }, studio, { ...prefs, hidden: ["media"] }, true),
  ).toThrow();
});
