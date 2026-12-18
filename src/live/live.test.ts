import { expect, test, vi, afterEach } from "vitest";
import { choose, position, type Session } from "./api";
import defaults from "./defaults.json";
import { createEngine, useHub } from "../engine/state";
const a: Session = {
  id: "a",
  source: "Music",
  controls: [],
  playing: true,
  position: 1000,
  duration: 60000,
  stamp: 100,
  rate: 1.5,
};
const b = { ...a, id: "b", source: "VLC", playing: false, current: true };
const state = useHub.getState;
afterEach(() => {
  useHub.setState(useHub.getInitialState(), true);
  vi.useRealTimers();
});
test("session selection and elapsed time use source, rate, timestamps and bounds", () => {
  expect(choose([b, a], "", "")).toBe(a);
  expect(choose([b, a], "b", "")).toBe(b);
  expect(choose([b, a], "", "VLC")).toBe(b);
  expect(choose([a], "b", "")).toBe(a);
  expect(choose([], "a", "")).toBeUndefined();
  expect(position(a, 1100)).toBe(2500);
  expect(position(b, 1100)).toBe(1000);
  expect(position(a, 99999)).toBe(60000);
});
test("interruption restores media, keeps the timer and cleans hidden deadlines", () => {
  vi.useFakeTimers();
  const hub = createEngine();
  function show(id: string, persistent = true) {
    hub.present({
      id,
      title: id,
      persistent,
      progress: 0,
      priority: 3,
      expires: Date.now() + 2000,
    });
  }
  show("timer");
  show("media");
  show("files-1");
  show("files-1", false);
  expect(state().activity?.id).toBe("files-1");
  expect(state().activities).toHaveLength(3);
  vi.advanceTimersByTime(2001);
  expect(state().activity?.id).toBe("media");
  hub.cycle();
  expect(state().activity?.id).toBe("timer");
  show("power-warning", false);
  expect(state().activity?.id).toBe("power-warning");
  vi.advanceTimersByTime(2001);
  expect(state().activity?.id).toBe("timer");
  hub.dismiss();
  show("timer");
  expect(state().activities).toHaveLength(1);
  hub.remove("timer");
  show("timer");
  hub.preferences({ ...defaults, dnd: true });
  show("power-full", false);
  expect(state().activities).toHaveLength(2);
  hub.preferences({ ...defaults, priority: { ...defaults.priority, media: 0 } });
  expect(state().activity?.id).toBe("timer");
  hub.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
test("one thousand updates are bounded, coalesced and preserve interactive states", () => {
  vi.useFakeTimers();
  const hub = createEngine();
  hub.send("expand");
  const release = hub.hold();
  for (let i = 0; i < 1000; i++)
    hub.present({
      id: String(i),
      title: String(i),
      priority: 2,
      progress: i % 100,
      expires: Date.now() + 500,
    });
  expect(state().mode).toBe("expanded");
  expect(state().activities).toHaveLength(32);
  hub.send("drop");
  vi.advanceTimersByTime(900);
  expect(state().mode).toBe("drop");
  expect(state().activities).toHaveLength(0);
  hub.send("endDrop");
  release();
  hub.dispose();
});
