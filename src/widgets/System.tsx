import { useState } from "react";
import {
  BatteryMedium,
  Cpu,
  MemoryStick,
  HardDrive,
  Wifi,
  Thermometer,
  Monitor,
  type LucideIcon,
} from "lucide-react";
import { clock, useUtils, type Metric } from "../utilities/api";
import { names, value, reading, size } from "../utilities/metrics";
const icons: Record<string, LucideIcon> = {
  cpu: Cpu,
  memory: MemoryStick,
  battery: BatteryMedium,
  disk: HardDrive,
  network: Wifi,
  gpu: Monitor,
  temperature: Thermometer,
};

function Details({ m, id }: { m: Metric; id: string }) {
  const { cpu, memory, battery, network } = m;
  const absent = "Unavailable";
  if (id === "cpu" && cpu)
    return (
      <>
        {cpu.model || "Unknown model"} · {cpu.logical} logical · {cpu.physical ?? "unknown"}{" "}
        physical
        <br />
        {cpu.cores?.map((n, i) => `Core ${i + 1} · ${Math.round(n)}%`).join("   ") ?? "Sampling…"}
      </>
    );
  if (id === "memory" && memory)
    return (
      <>
        {size(memory.used)} used of {size(memory.total)} · {size(memory.available)} available
      </>
    );
  if (id === "battery" && battery)
    return (
      <>
        {battery.state} · {battery.power} power · Time left{" "}
        {battery.remaining ? clock(battery.remaining * 1000) : absent} · Health{" "}
        {battery.health != null ? `${battery.health}%` : absent} · Cycles {battery.cycles ?? absent}
      </>
    );
  if (id === "disk" && m.disk?.length)
    return (
      <>
        {m.disk.map((d) => (
          <div key={d.mount}>
            {d.mount} · {Math.round(d.load)}% · {size(d.used)} of {size(d.total)} · {size(d.free)}{" "}
            free
          </div>
        ))}
      </>
    );
  if (id === "network" && network?.interfaces.length)
    return (
      <>
        Session ↓ {size(network.total[0])} ↑ {size(network.total[1])} ·{" "}
        {network.interfaces.join(", ")}
      </>
    );
  if (id === "temperature" && m.temperature != null) return <>Highest available CPU sensor</>;
  if (id === "gpu" && m.gpu != null) return <>Busiest reported GPU</>;
  return <>Unavailable on this device or restricted by the OS</>;
}
function Chart({ history, id }: { history: Metric[]; id: string }) {
  const samples = history.flatMap((m) => {
    const n = value(m, id);
    return n == null ? [] : [n];
  });
  if (!samples.length) return null;
  const top = id === "network" ? Math.max(1, ...samples) : Math.max(100, ...samples);
  const points = samples
    .map((n, i) => [(100 * i) / Math.max(1, samples.length - 1), 28 - (n / top) * 26].join(","))
    .join(" ");
  return (
    <svg className="trace" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      {samples.length > 1 && (
        <>
          <polygon points={`0,30 ${points} 100,30`} fill="currentColor" opacity=".13" />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
    </svg>
  );
}
export default function System() {
  const history = useUtils((s) => s.history),
    p = useUtils((s) => s.prefs.system);
  const m = history.at(-1);
  const [detail, show] = useState("");
  return (
    <div className="hub monitor-ui">
      <div className="results">
        <div className="metrics">
          {p.metrics.map((id) => {
            const Icon = icons[id],
              v = reading(m, id);
            const rate = m?.network?.rate;
            const desc = !m
              ? "Sampling…"
              : v === "—"
                ? (id === "cpu" && m.cpu) || (id === "network" && m.network?.interfaces.length)
                  ? "Sampling…"
                  : "Unavailable"
                : id === "battery"
                  ? m.battery?.state
                  : id === "memory" && m.memory
                    ? `${size(m.memory.used)} used`
                    : id === "disk" && m.disk?.[0]
                      ? `${size(m.disk[0].free)} free`
                      : id === "cpu"
                        ? `${m.cpu?.logical} logical cores`
                        : null;
            return (
              <div key={id} className="metric" data-key={id}>
                <button
                  type="button"
                  aria-expanded={id === detail}
                  onClick={() => show(id === detail ? "" : id)}
                >
                  <span>
                    <Icon />
                    {names[id]}
                  </span>
                  <strong>
                    {v}
                    {id === "network" && rate && `   ↑ ${size(rate[1])}/s`}
                  </strong>
                  <small>{desc}</small>
                  <Chart history={history} id={id} />
                </button>
                {id === detail && m && (
                  <div className="metric-detail">
                    <Details m={m} id={id} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!p.metrics.length && <div className="nothing">Choose metrics in settings</div>}
      </div>
      <div className="foot">
        <span>
          {m?.os ?? "System"} {m?.uptime != null && ` · Up ${clock(m.uptime * 1000)}`}
        </span>
        <span>{p.interval}s samples</span>
      </div>
    </div>
  );
}
