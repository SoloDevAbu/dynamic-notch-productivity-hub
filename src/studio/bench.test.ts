import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { current, templates } from "./model";
import { sequence } from "./runner";
import { extensions, install, validatePackage } from "./packages";
import clock from "../../examples/widgets/clock.json";
import { pack, merge, parse, sections } from "./portable";
import { capture, switchProfile } from "./profiles";
import { initial } from "../settings/model";

it("keeps 1,000 studio cycles bounded with browser service adapters", async () => {
  const results: Record<string, unknown> = {};
  const measure = async (key: string, run: (i: number) => Promise<void> | void) => {
    const ms = [];
    for (let i = 0; i < 1000; i++) {
      const start = performance.now();
      await run(i);
      ms.push(performance.now() - start);
    }
    results[key] = {
      count: ms.length,
      totalMs: ms.reduce((a, b) => a + b, 0),
      p95Ms: ms.sort((a, b) => a - b)[949],
    };
  };
  let steps = 0;
  await measure("workflow", () =>
    sequence(templates[0], async () => {
      steps++;
    }),
  );
  expect(steps).toBe(4000);
  await measure("profile", (i) => switchProfile(i % 2 ? "Personal" : "Focus"));
  expect(current().profiles).toHaveLength(5);
  expect(current().active).toBe("Personal");
  const m = validatePackage(clock);
  await measure("extension", () => {
    const addons = install([], m);
    addons[0].enabled = true;
    if (extensions(JSON.stringify({ addons })).size !== 1 || extensions("").size !== 0)
      throw Error("Widget registry leaked");
  });
  const snapshot = capture("Personal", "Personal");
  await measure("transfer", () => {
    const cfg = parse(JSON.stringify(pack(current(), snapshot, [...sections])));
    merge(cfg, current(), initial, false);
  });
  mkdirSync("reports/perf", { recursive: true });
  writeFileSync("reports/perf/studio-web.json", JSON.stringify(results));
}, 60000);
