import type { Metric } from "./api";
export const names: Record<string, string> = {
  cpu: "CPU",
  memory: "RAM",
  battery: "Battery",
  disk: "Storage",
  network: "Network",
  temperature: "CPU temp",
  gpu: "GPU",
};
export function size(value: number) {
  const i = Math.min(4, Math.max(0, Math.floor(Math.log10(Math.max(1, value)) / 3)));
  return `${Number((value / 1000 ** i).toFixed(i ? 1 : 0))} ${["B", "KB", "MB", "GB", "TB"][i]}`;
}
export function value(m: Metric, key: string) {
  switch (key) {
    case "cpu":
      return m.cpu?.load;
    case "memory":
      return m.memory?.load;
    case "disk":
      return m.disk?.[0]?.load;
    case "battery":
      return m.battery?.charge;
    case "network":
      return m.network?.rate?.[0];
    case "gpu":
      return m.gpu;
    case "temperature":
      return m.temperature;
  }
}
export function reading(m: Metric | undefined, key: string) {
  const n = m && value(m, key);
  if (n == null) return "—";
  return key === "network"
    ? `↓ ${size(n)}/s`
    : Math.round(n) + (key === "temperature" ? "°C" : "%");
}
