import { afterEach, expect, test, vi } from "vitest";
import { createEngine, useHub } from "../engine/state";
import { counts, stage, recover, forget, commit } from "./drafts";
import { bytes, request } from "./api";

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});
test("typing and nested menus hold the notch until both release", () => {
  vi.useFakeTimers();
  const engine = createEngine();
  engine.send("expand");
  const one = engine.hold(),
    two = engine.hold();
  engine.send("leave");
  one();
  one();
  engine.send("outside");
  vi.advanceTimersByTime(2000);
  expect(useHub.getState().mode).toBe("expanded");
  two();
  vi.advanceTimersByTime(2000);
  expect(useHub.getState().mode).toBe("idle");
  engine.dispose();
});
test("recover latest draft and discard only acknowledged versions", async () => {
  const n = { id: crypto.randomUUID(), title: "Trail", markdown: true, body: "First" };
  stage(n);
  expect(recover()).toEqual(n);
  const save = commit(n);
  const latest = { ...n, body: "Second" };
  stage(latest);
  await save;
  expect(recover(n.id)).toEqual(latest);
  await commit(latest);
  expect(recover()).toBeUndefined();
  expect(await request({ op: "note", id: n.id })).toEqual(latest);
  stage(n);
  forget(n.id);
  expect(recover()).toBeUndefined();
});
test("ignore malformed recovery data and count unicode", () => {
  localStorage.setItem("notch-draft-bad", "{");
  expect(recover()).toBeUndefined();
  const draft = { id: "second", title: "Unsent", body: "draft", markdown: false };
  stage(draft);
  expect(recover()).toEqual(draft);
  forget(draft.id);
  expect(counts("yes\n🌿")).toEqual({ words: 2, characters: 5 });
  expect(counts("  ").words).toBe(0);
  expect(bytes(1048576)).toBe("1.0 MB");
});
