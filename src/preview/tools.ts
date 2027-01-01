import type { Config, Request, Input, Status } from "../hub/fileTools";
import { engine } from "../engine/state";
import defaults from "../hub/tools.json";
import { mockShelf } from "./mock";
import alpine from "./alpine.webp";
const key = "preview-file-tools";
const jobs: Status[] = [];
const selections = new Map<string, Input[]>();
let inputs: Input[] = [];
function emit(name: string, detail: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail: structuredClone(detail) }));
}
function update(j: Status) {
  emit("tools-status", j);
  const finished = j.state !== "running";
  engine.present({
    id: `files-${j.id}`,
    title: finished
      ? j.state === "complete"
        ? `${j.total} processed`
        : "Processing cancelled"
      : `Processing ${j.done + 1} of ${j.total}`,
    progress: j.percent,
    priority: finished ? 4 : 2,
    persistent: !finished,
    expires: Date.now() + 4500,
  });
}
export function simulate(r: Request) {
  const config: Config = JSON.parse(localStorage.getItem(key) || "null") ?? {
    options: defaults,
    folder: null,
  };
  switch (r.op) {
    case "preferences":
      return config;
    case "configure":
    case "directory":
      if (r.op === "configure") config.options = r.options;
      else {
        config.folder = "Downloads";
        config.options.beside = false;
      }
      localStorage.setItem(key, JSON.stringify(config));
      emit("tools-options", config);
      return config;
    case "inputs": {
      const shelf = mockShelf();
      inputs = r.ids
        ? r.ids.flatMap((id) =>
            shelf
              .filter((i) => i.id === id)
              .map((i) => ({
                token: id,
                name: i.title,
                kind: /^(png|webp|jpg|jpeg|tif|tiff|bmp|gif)$/i.test(i.kind)
                  ? "image"
                  : /^(mp4|mov|mkv|avi|webm)$/i.test(i.kind)
                    ? "video"
                    : /^(wav|flac|m4a|aac|opus|ogg|mp3)$/i.test(i.kind)
                      ? "audio"
                      : i.kind,
                size: i.size,
              })),
          )
        : [
            {
              token: "sample",
              kind: r.folders ? "folder" : "image",
              name: r.folders ? "Design assets" : "Alpine.jpg",
              size: r.folders ? 0 : 5033165,
            },
          ];
      if (!r.ids && !r.folders && new URLSearchParams(location.search).has("studio")) {
        const audio = location.search.includes("studio=audio");
        inputs = [
          {
            token: "demo",
            name: audio ? "Evening.wav" : "Summit.mp4",
            kind: audio ? "audio" : "video",
            size: 18310000,
          },
        ];
      }
      return inputs;
    }
    case "thumbnail":
    case "output":
      return alpine;
    case "inspect": {
      const kind = inputs.find((i) => i.token === r.token)?.kind;
      if ((kind === "video" || kind === "audio") && r.token !== "demo")
        throw new Error("Install the offline media kit · see user guide");
      if (kind === "video" || kind === "audio")
        return {
          duration: 90,
          streams:
            kind === "video"
              ? [{ codec_name: "h264", width: 1920, height: 1080, avg_frame_rate: "30/1" }]
              : [{ codec_name: "pcm", sample_rate: "48000", channels: 2 }],
        };
      if (kind === "pdf") return { pages: 12 };
      if (kind === "zip")
        return {
          count: 3,
          unpacked: 900000,
          list: ["Alpine.jpg", "Assets/logo.png", "Project brief.pdf"].map((name, index) => ({
            name,
            index,
            size: 300000,
          })),
        };
      return { format: "JPEG", width: 3840, height: 2160, orientation: 1, exif: true, gps: false };
    }
    case "jobs":
      return structuredClone(jobs);
    case "start":
    case "chain":
    case "retry": {
      const files =
        r.op !== "start"
          ? (selections.get(r.job) ?? [])
          : r.tokens.flatMap((t) => inputs.filter((i) => i.token === t));
      const j: Status = {
        id: crypto.randomUUID(),
        op: "plan" in r ? r.plan.op : "convert",
        total: files.length,
        failed: 0,
        done: 0,
        percent: 0,
        state: "running",
      };
      jobs.unshift(j);
      selections.set(j.id, files);
      update(j);
      const timer = setInterval(() => {
        if (j.state !== "running") {
          clearInterval(timer);
          return;
        }
        j.percent += 10;
        j.done = Math.floor((j.total * j.percent) / 100);
        if (j.percent === 100) j.state = "complete";
        update(j);
      }, 220);
      return { ...j };
    }
    case "cancel": {
      const j = jobs.find((i) => i.id === r.job);
      if (j) {
        j.state = "cancelled";
        update(j);
      }
      return j;
    }
    case "results": {
      const files = (selections.get(r.job) ?? []).slice(
        0,
        jobs.find((j) => j.id === r.job)?.done ?? 0,
      );
      return {
        total: files.length,
        items: files.slice(r.offset, r.offset + 30).map((f) => ({
          source: f.name,
          name: `Processed ${f.name}`,
          kind: f.kind,
          added: true,
          before: f.size,
          after: Math.floor(f.size * 0.6),
        })),
      };
    }
    case "dismiss":
      jobs.splice(
        jobs.findIndex((i) => i.id === r.job),
        1,
      );
      selections.delete(r.job);
  }
}
