import { Profiler } from "react";
import { render, act, cleanup } from "@testing-library/react";
import { test, expect, vi } from "vitest";
import { useHub } from "../engine/state";
import { Panel } from "./Panel";

test("background progress does not rerender the expanded widget tree", () => {
  const renderCount = vi.fn();
  const scroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = vi.fn();
  const previous = useHub.getState();
  try {
    useHub.setState({ mode: "expanded", widget: "" });
    render(
      <Profiler id="widgets" onRender={renderCount}>
        <Panel reduced />
      </Profiler>,
    );
    const count = renderCount.mock.calls.length;
    for (let i = 0; i < 20; i++)
      act(() =>
        useHub.setState({
          activity: {
            id: "files-job",
            priority: 1,
            progress: i,
            title: "Processing",
            expires: Infinity,
            persistent: true,
          },
        }),
      );
    expect(renderCount.mock.calls.length - count).toBe(0);
  } finally {
    cleanup();
    Element.prototype.scrollIntoView = scroll;
    useHub.setState(previous, true);
  }
});
