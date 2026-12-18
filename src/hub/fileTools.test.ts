import { it, expect } from "vitest";
import { actions, draft } from "./fileTools";
import defaults from "./tools.json";
const file = (kind: string) => ({ name: "test", size: 1, kind, token: "id" });
it("restricts contextual tools to compatible groups", () => {
  expect(actions([file("pdf")])).not.toContain("merge");
  expect(actions([file("pdf"), file("pdf")])[0]).toBe("merge");
  expect(actions([file("folder"), file("image")])).toEqual(["zip"]);
  expect(actions([file("zip")])[0]).toBe("extract");
  expect(actions([file("gz")])[0]).toBe("gunzip");
  expect(actions([file("pdf"), file("file")])).toEqual(["zip", "gzip"]);
});
it("defaults to safe compression and resets old selections", () => {
  const o = { ...defaults, format: "bmp" };
  const p = draft(o, "compress");
  expect(p.options.format).toBe("jpeg");
  expect(o.format).toBe("bmp");
  expect(p.selected).toEqual([]);
  expect(p.options.flatten).toBe(false);
});
