import Fuse from "fuse.js";
import { expect, test, vi } from "vitest";
import { append, display, initial, clock, type Entry, type Metric } from "./api";
import { reading } from "./metrics";
import { createIndex } from "./search";
import defaults from "./defaults.json";
import { createEngine, useHub } from "../engine/state";
test("search ranks favourites, recent items and tolerates spelling errors only when enabled", () => {
  const base: Entry = {
    label: "Calculator",
    id: "1",
    kind: "app",
    recent: null,
    position: null,
    pinned: false,
    available: true,
    custom: false,
  };
  const apps = [
    base,
    { ...base, label: "Mail", position: 1 },
    { ...base, label: "Terminal", recent: 500 },
    { ...base, label: "Maps", pinned: true, position: 3 },
  ];
  const large = createIndex(
    Array.from({ length: 1000 }, (_, i) => ({ ...base, id: String(i), label: `Calculator ${i}` })),
    true,
  );
  const then = performance.now();
  for (let i = 0; i < 30; i++) expect(large(`clculator ${i}`).length).toBeGreaterThan(0);
  console.log("Mean fuzzy search over 1000 entries (ms)", (performance.now() - then) / 30);
  const index = createIndex(apps, true);
  expect(createIndex(apps, true)).toBe(index);
  expect(createIndex([...apps], true)).not.toBe(index);
  expect(index("").map((e) => e.label)).toEqual(["Maps", "Mail", "Terminal", "Calculator"]);
  expect(index("clculator")[0]).toEqual(base);
  const duplicate = { ...base, id: "other", label: "CALCULATOR" };
  for (const fuzzy of [true, false])
    expect(createIndex([base, duplicate], fuzzy)("Calculator")).toEqual([base, duplicate]);
  expect(createIndex(apps, false)("clculator")).toEqual([]);
});
test("countdowns round up, elapsed time rounds down and idle phases use current settings", () => {
  expect(clock(3600100)).toBe("01:00:00");
  expect(display({ ...initial, status: "running", elapsed: 1499999 }, defaults.focus)).toBe(
    "00:01",
  );
  expect(display({ ...initial, phase: "long" }, { ...defaults.focus, long: 12 })).toBe("12:00");
  expect(display({ ...initial, mode: "stopwatch", elapsed: 1999 }, defaults.focus)).toBe("00:01");
});
test("samples have both time and count bounds and missing measurements stay unavailable", () => {
  let h: Metric[] = [];
  for (let i = 0; i < 501; i++) h = append(h, { time: i * 1000 }, 600);
  expect(h).toHaveLength(300);
  expect(append(h, { time: 501000 }, 15)).toHaveLength(16);
  expect(reading(h[0], "cpu")).toBe("—");
  expect(reading({ ...h[0], gpu: 0 }, "gpu")).toBe("0%");
  expect(append(h, { time: 1 }, 60)).toHaveLength(1);
});
test("activity priority, shelf drag and editor locks preserve the underlying timer", () => {
  vi.useFakeTimers();
  const hub = createEngine();
  try {
    hub.ongoing(true);
    hub.present({
      id: "charging",
      priority: 3,
      title: "Charging",
      progress: 100,
      expires: Date.now() + 3000,
    });
    hub.present({
      id: "operation",
      priority: 4,
      title: "Added",
      progress: 100,
      expires: Date.now() + 1000,
    });
    expect(useHub.getState().activity?.id).toBe("operation");
    hub.send("drop");
    vi.advanceTimersByTime(1100);
    expect(useHub.getState().mode).toBe("drop");
    hub.send("endDrop");
    expect(useHub.getState().activity?.id).toBe("charging");
    vi.advanceTimersByTime(2000);
    expect(useHub.getState().mode).toBe("compact");
    hub.send("expand");
    const release = hub.hold();
    hub.send("leave");
    vi.advanceTimersByTime(3000);
    expect(useHub.getState().mode).toBe("expanded");
    release();
    vi.advanceTimersByTime(3000);
    expect(useHub.getState().mode).toBe("compact");
  } finally {
    hub.dispose();
    vi.useRealTimers();
  }
});

test("large catalogue filtering preserves Fuse ordering, duplicate names and typos", () => {
  const rows = Array.from(
    { length: 1800 },
    (_, i) =>
      ({
        id: String(i),
        label:
          ["Calendar", "CAFÉ", "Notes", "a😀b", "Studio", "こんにちは"][i % 6] + " " + (i % 350),
        kind: "app",
        position: null,
        recent: null,
        pinned: false,
        available: true,
        custom: false,
      }) satisfies Entry,
  );
  const reference = new Fuse(
    rows.map((row) => row.label.toLowerCase()),
    { isCaseSensitive: true, threshold: 0.38, ignoreLocation: true },
  );
  const search = createIndex(rows, true);
  for (const q of [
    "12",
    "こんにち",
    "01900",
    "scalendar",
    "CAFÉ",
    "14",
    "😀b",
    "cáfe",
    "Studo 21",
    "Studio10",
    "notes 88",
    "a".repeat(33),
    "XYZ",
  ]) {
    expect(search(q).map((row) => row.id)).toEqual(
      reference.search(q.toLowerCase()).map((r) => rows[r.refIndex].id),
    );
  }
});
