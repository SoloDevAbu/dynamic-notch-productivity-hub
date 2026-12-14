import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { App } from "./App";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("browser preview works without native IPC", () => {
  render(<App />);
  expect(screen.getByRole("status").textContent).toBe("Ready to check");
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByRole("status").textContent).toBe("Browser check passed");
  expect(invoke).not.toHaveBeenCalled();
});

test("desktop displays the local command response", async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockResolvedValue("Local check passed");
  render(<App />);
  fireEvent.click(screen.getByRole("button"));
  await screen.findByText("Local check passed");
  expect(invoke).toHaveBeenCalledWith("check_setup");
});

test("desktop surfaces IPC errors", async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockRejectedValue(new Error("IPC failed"));
  render(<App />);
  fireEvent.click(screen.getByRole("button"));
  await screen.findByText("Local check failed");
});
