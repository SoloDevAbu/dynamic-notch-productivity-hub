import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { createEngine, useHub } from "./engine/state";
import { initial, validate, visible } from "./settings/model";
import { registry, buildRegistry } from "./widgets/registry";
import { dimensions, transition } from "./engine/animation";
import Settings from "./settings/Settings";

let hub: ReturnType<typeof createEngine>;
beforeEach(() => {
  useHub.setState(useHub.getInitialState(), true);
  vi.useFakeTimers();
  hub = createEngine();
});
afterEach(() => {
  hub.dispose();
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});
const state = useHub.getState;
test("rapid pointer changes cancel expansion and stale completions", () => {
  for (let i = 0; i < 15; i++) {
    hub.send("enter");
    expect(state().mode).toBe("hovered");
    vi.advanceTimersByTime(200);
    hub.send("leave");
  }
  vi.advanceTimersByTime(500);
  expect(state().mode).toBe("idle");
  const old = state().generation;
  hub.send("enter");
  vi.advanceTimersByTime(initial.hoverDelay);
  hub.finish(old);
  expect(state().phase).toBe("transitioning");
  hub.finish(state().generation);
  expect(state().phase).toBe("expanded");
});
test("interaction lock, reentry and pin suppress collapse", () => {
  hub.send("expand");
  hub.send("lock");
  hub.send("leave");
  vi.advanceTimersByTime(3000);
  expect(state().mode).toBe("expanded");
  hub.send("unlock");
  vi.advanceTimersByTime(500);
  hub.send("enter");
  vi.advanceTimersByTime(1000);
  expect(state().mode).toBe("expanded");
  hub.configure({ ...initial, pinned: true });
  hub.send("outside");
  hub.send("leave");
  vi.advanceTimersByTime(1000);
  expect(state().mode).toBe("expanded");
  hub.send("escape");
  expect(state().mode).toBe("idle");
});
test("drag restores compact, hidden state suppresses drag and hover", () => {
  hub.send("compact");
  hub.send("drop");
  expect(state().mode).toBe("drop");
  hub.send("endDrop");
  expect(state().mode).toBe("compact");
  hub.send("hide");
  hub.send("drop");
  hub.send("enter");
  vi.advanceTimersByTime(1200);
  expect(state().mode).toBe("hidden");
  hub.send("show");
  expect(state().phase).toBe("compact");
});
test("activities resume by priority until their deadlines", () => {
  const item = {
    id: "slow",
    priority: 1,
    expires: Date.now() + 4000,
    title: "Sample",
    progress: 20,
  };
  hub.present(item);
  hub.present({ ...item, id: "fast", priority: 2, expires: Date.now() + 2000 });
  hub.present({ ...item, progress: 80 });
  expect(state().activity?.id).toBe("fast");
  vi.advanceTimersByTime(2000);
  expect(state().activity?.progress).toBe(80);
  vi.advanceTimersByTime(2000);
  expect(state().mode).toBe("idle");
});
test("settings normalization preserves all registered widgets", () => {
  const s = validate({
    order: ["focus", "focus", "other"],
    height: -1,
    accent: "bad",
    speed: 999,
    disabled: ["focus"],
    hidden: ["shelf"],
  });
  expect(s.height).toBe(22);
  expect(s.speed).toBe(180);
  expect(s.accent).toBe(initial.accent);
  expect(s.order).toHaveLength(12);
  expect(visible(s)).toHaveLength(10);
  expect(s.defaultWidget).toBe("clipboard");
  expect(validate({ version: 99 })).toEqual(initial);
});
test("registration rejects duplicate identifiers and navigation skips disabled widgets", () => {
  const entries = [...registry.values()];
  expect(entries).toHaveLength(12);
  expect(() => buildRegistry([...entries, entries[0]])).toThrow();
  hub.select("notes");
  expect(state().widget).toBe("notes");
  hub.configure({ ...initial, disabled: ["notes"] });
  hub.select("notes");
  expect(state().widget).toBe("shelf");
});
test("reduced motion removes springs, display bounds constrain expansion", () => {
  expect(transition(initial, true)).toEqual({ duration: 0 });
  expect(dimensions("expanded", initial, undefined, 330).width).toBe(330);
  expect(
    dimensions(
      "idle",
      initial,
      { name: "Mac", id: "mac", width: 1500, height: 900, cutout: 200, inset: 38, scale: 2 },
      1500,
    ).height,
  ).toBe(38);
});
test("settings switch updates the store and preview persistence", () => {
  render(<Settings />);
  fireEvent.click(screen.getByRole("switch", { name: "Enable notch" }));
  expect(state().mode).toBe("hidden");
  expect(JSON.parse(localStorage.getItem("notch-preview") ?? "{}").enabled).toBe(false);
});

test("a file drag supersedes collapse, then a completed drop reveals the shelf", () => {
  hub.send("enter");
  vi.advanceTimersByTime(initial.hoverDelay);
  hub.send("leave");
  hub.send("drop");
  hub.send("outside");
  vi.advanceTimersByTime(initial.collapseDelay * 2);
  expect(state().mode).toBe("drop");
  hub.send("acceptDrop");
  vi.advanceTimersByTime(initial.collapseDelay * 2);
  expect(state().mode).toBe("expanded");
  hub.send("leave");
  vi.advanceTimersByTime(initial.collapseDelay);
  expect(state().mode).toBe("idle");
  hub.configure({ ...initial, drag: false });
  hub.send("drop");
  hub.send("acceptDrop");
  expect(state().mode).toBe("idle");
});
