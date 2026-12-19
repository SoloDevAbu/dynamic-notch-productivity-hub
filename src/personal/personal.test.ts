import { expect, test } from "vitest";
import { day, meeting, valid } from "./api";
import { range } from "./Calendar";
import { visibleActions } from "./Actions";
import { ranked, category } from "../engine/activities";
import defaults from "./defaults.json";
import live from "../live/defaults.json";
import { validate, initial } from "../settings/model";

test("month grid respects start of week and leap days", () => {
  const d = new Date(2028, 1, 29);
  expect(day(range(d, "Week", true).days[0])).toBe("2028-02-28");
  expect(range(d, "Month", false).days.map(day)).toContain("2028-02-29");
  expect(range(d, "Upcoming", false).days).toHaveLength(30);
});
test("meeting destinations never accept credentials or executable schemes", () => {
  expect(meeting("https://example.test/a?token=123")).toBe(true);
  for (const u of [
    "https://me@host/",
    "https://a\\b",
    "javascript:alert(1)",
    "file:///x",
    "https://a\nb",
  ])
    expect(meeting(u)).toBe(false);
});
test("preferences preserve opt out, order and shortcut uniqueness", () => {
  const order = initial.order.slice(0, 9).reverse();
  const s = validate({ ...initial, version: 4, order, defaultWidget: "", disabled: order });
  expect(s.disabled).toEqual(s.order);
  expect(s.order.slice(0, 9)).toEqual(order);
  expect(valid(defaults)).toBe(true);
  expect(valid({ ...defaults, keys: { note: 3, reminder: 3 } })).toBe(false);
  expect(valid({ ...defaults, keys: { reminder: 9 } })).toBe(true);
  expect(visibleActions({ ...defaults, hidden: ["note"], pins: ["calendar"] })[0]).toBe("calendar");
});
test("transient personal actions respect DND and coexist with ongoing work", () => {
  const queue = ["event-now", "task-alert", "quick-result", "media", "timer"].map((id) => ({
    id,
    group: category(id),
    title: id,
    priority: 2,
    progress: 0,
    expires: Infinity,
    persistent: id === "timer" || id === "media",
  }));
  expect(ranked(queue, live, false)[0].id).toBe("task-alert");
  expect(ranked(queue, live, true).map((a) => a.id)).toEqual(["media", "timer"]);
});
