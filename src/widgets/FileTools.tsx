import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  FolderPlus,
  FolderOpen,
  GripVertical,
  Images,
  FileText,
  FileArchive,
  Layers,
  Plus,
  X,
  Check,
  History,
  ArrowUpRight,
  Play,
} from "lucide-react";
import { engine } from "../engine/state";
import { bytes, useData, usePage, startDrag } from "../hub/api";
import { useVisibleImage } from "../hub/images";
import { Tool, Pages, SearchBox } from "../hub/ui";
import {
  actions,
  active,
  call,
  draft,
  names,
  subscribe,
  useTools,
  type Input,
  type Status,
  type Results,
  type Info,
  type Plan,
  type Op,
} from "../hub/fileTools";
import { Fields, useConfig } from "./ToolFields";
import MediaFields, { MediaKitHelp } from "./MediaFields";
import "./fileTools.css";
export { ToolSettings } from "./ToolFields";
const set = useTools.setState;
function go(view: string) {
  set({ view, error: "" });
}
function fail(error: unknown) {
  set({ error: String(error) });
}
function update(change: Partial<Plan>) {
  set((s) => ({ plan: { ...s.plan, ...change } }));
}
async function task(fn: () => Promise<void>) {
  if (useTools.getState().busy) return;
  const release = engine.hold();
  set({ busy: true, error: "" });
  try {
    await fn();
  } catch (e) {
    fail(e);
  } finally {
    set({ busy: false });
    release();
  }
}
function Thumb({
  item,
  job,
  index,
}: {
  item: Pick<Input, "kind"> & { token?: string };
  job?: string;
  index?: number;
}) {
  const token = item.token;
  const load = useCallback(
    () =>
      call<string>(
        job
          ? { op: "output", job, index: index ?? 0, action: "thumbnail" }
          : { op: "thumbnail", token: token ?? "" },
      ),
    [token, job, index],
  );
  const { ref, src } = useVisibleImage(item.kind === "image", load);
  const Icon = item.kind === "image" ? Images : item.kind === "zip" ? FileArchive : FileText;
  return (
    <span className="tile" ref={ref}>
      {src ? <img src={src} alt="" /> : <Icon />}
    </span>
  );
}
function Pager({
  at,
  total,
  step,
  turn,
}: {
  at: number;
  total: number;
  step: number;
  turn: (n: number) => void;
}) {
  return total > step ? (
    <div className="pager">
      <Tool icon={ArrowLeft} label="Previous page" disabled={!at} click={() => turn(at - step)} />
      {at + 1}–{Math.min(total, at + step)} of {total}
      <Tool
        icon={ArrowUpRight}
        label="Next page"
        disabled={at + step >= total}
        click={() => turn(at + step)}
      />
    </div>
  ) : null;
}
function ToolWarning({ error }: { error: string }) {
  return error.includes("offline media kit") ? (
    <MediaKitHelp missing />
  ) : (
    <p className="warning">{error}</p>
  );
}
function Inspection({ item, extract = false }: { item: Input; extract?: boolean }) {
  const [offset, turn] = useState(0);
  const [info, setInfo] = useState<Info>();
  const [error, problem] = useState("");
  const selected = useTools((s) => s.plan.selected);
  useEffect(() => {
    if (!["pdf", "image", "zip", "video", "audio"].includes(item.kind)) return;
    let live = true;
    call<Info>({ op: "inspect", token: item.token, offset })
      .then((v) => {
        if (live) setInfo(v);
      })
      .catch((e) => {
        if (live) problem(String(e));
      });
    return () => {
      live = false;
    };
  }, [item, offset]);
  if (error) return <ToolWarning error={error} />;
  if (!info) return null;
  if (info.streams)
    return (
      <p>
        {Number(info.duration).toFixed(1)}s ·{" "}
        {info.streams
          .map(
            (s) =>
              s.codec_name +
              (s.width
                ? ` ${s.width}×${s.height} · ${s.avg_frame_rate} fps`
                : s.sample_rate
                  ? ` ${s.sample_rate} Hz · ${s.channels} ch`
                  : ""),
          )
          .join(" / ")}
      </p>
    );
  if (info.format)
    return (
      <p>
        {info.format} · {info.width} × {info.height} · Orientation {info.orientation} ·{" "}
        {info.exif ? "EXIF" : "No EXIF detected"}
        {info.gps ? " · GPS" : ""}
      </p>
    );
  if (info.pages) return <p>{info.pages} pages</p>;
  if (!info.list) return null;
  return (
    <>
      <p>
        {info.count} entries · {bytes(info.unpacked)} unpacked
        {extract &&
          (selected.length ? ` · ${selected.length} selected` : " · Extract all unless checked")}
      </p>
      {info.list.map((i) => (
        <div className="entry" key={i.index}>
          {extract && !i.dir && (
            <input
              type="checkbox"
              aria-label={i.name}
              checked={selected.includes(i.index)}
              onChange={(e) =>
                update({
                  selected: e.target.checked
                    ? [...selected, i.index]
                    : selected.filter((x) => x !== i.index),
                })
              }
            />
          )}
          <span className="caption">
            <strong>{i.name}</strong>
          </span>
          {bytes(i.size)}
        </div>
      ))}
      <Pager at={offset} total={info.count ?? 0} step={40} turn={turn} />
    </>
  );
}
function ShelfSelect({ pick }: { pick: (ids: string[]) => void }) {
  const [q, search] = useState("");
  const page = usePage("shelf", q);
  const [ids, select] = useState<string[]>([]);
  return (
    <>
      <div className="tools">
        <Tool label="Back" icon={ArrowLeft} click={() => go("home")} />
        <SearchBox q={q} label="Find shelf items" set={search} />
        <Tool
          label="Use selection"
          active
          icon={Check}
          disabled={!ids.length}
          click={() => pick(ids)}
        >
          Use {ids.length}
        </Tool>
      </div>
      <div className="results">
        {page.items.map((i) => (
          <label key={i.id} className="entry">
            <input
              type="checkbox"
              disabled={i.missing}
              checked={ids.includes(i.id)}
              onChange={(e) =>
                select(e.target.checked ? [...ids, i.id] : ids.filter((id) => id !== i.id))
              }
            />
            <span className="caption">
              <strong>{i.title}</strong>
            </span>
            {bytes(i.size)}
          </label>
        ))}
        {!page.total && <p>No matching files</p>}
      </div>
      <Pages page={page} />
    </>
  );
}
function FileList({ files }: { files: Input[] }) {
  const [at, turn] = useState(0);
  function move(index: number, to: number) {
    const next = files.slice();
    const [moved] = next.splice(index, 1);
    if (to >= 0) next.splice(to, 0, moved);
    if (at >= next.length) turn(Math.max(0, at - 10));
    const plan = useTools.getState().plan;
    set({
      files: next,
      plan: actions(next).includes(plan.op) ? plan : draft(plan.options, actions(next)[0]),
    });
  }
  return (
    <>
      <div className="tools">
        <Tool icon={ArrowLeft} label="Back" click={() => go("edit")} />
        Input order · {files.length}
        <Pager at={at} turn={turn} step={10} total={files.length} />
      </div>
      <div className="results">
        {files.slice(at, at + 10).map((f, i) => (
          <div className="entry" key={f.token}>
            <Thumb item={f} />
            <span className="caption">
              <strong>{f.name}</strong>
              <small>{bytes(f.size)}</small>
              {f.kind === "pdf" && <Inspection item={f} />}
            </span>
            <Tool
              label="Move up"
              icon={ArrowUp}
              disabled={!at && !i}
              click={() => move(at + i, at + i - 1)}
            />
            <Tool
              label="Move down"
              icon={ArrowDown}
              disabled={at + i === files.length - 1}
              click={() => move(at + i, at + i + 1)}
            />
            <Tool
              label="Remove input"
              icon={X}
              disabled={files.length === 1}
              click={() => move(at + i, -1)}
            />
          </div>
        ))}
      </div>
    </>
  );
}
function Outputs({ job }: { job: string }) {
  const [offset, turn] = useState(0);
  const [results, show] = useState<Results>();
  useEffect(() => {
    let live = true;
    call<Results>({ op: "results", job, offset })
      .then((r) => {
        if (live) show(r);
      })
      .catch(fail);
    return () => {
      live = false;
    };
  }, [job, offset]);
  return (
    <>
      {results?.items.map((v, i) => {
        const index = i + offset;
        const change = v.before ? Math.round(100 - (100 * v.after) / v.before) : 0;
        const send = (action: string) => call({ op: "output", job, index, action });
        return (
          <div className="entry" key={index}>
            <Thumb item={{ kind: v.kind ?? "file" }} job={job} index={index} />
            <span className="caption">
              <strong title={v.source}>{v.name ?? v.source}</strong>
              {v.error ? (
                <ToolWarning error={v.error} />
              ) : (
                <small>
                  {bytes(v.before)} → {bytes(v.after)}{" "}
                  {change !== 0 && (change > 0 ? ` · ${change}% saved` : ` · ${-change}% larger`)}
                  {v.added && " · Shelf"}
                </small>
              )}
            </span>
            {v.name && (
              <>
                <Tool
                  label={
                    v.kind === "audio" || v.kind === "video"
                      ? "Play preview in default player"
                      : "Open output"
                  }
                  icon={ArrowUpRight}
                  click={() => void send("open").catch(fail)}
                />
                <Tool
                  label="Reveal output"
                  icon={FolderOpen}
                  click={() => void send("reveal").catch(fail)}
                />
                <button
                  type="button"
                  aria-label="Drag output"
                  title="Drag output"
                  onMouseDown={(e) => {
                    if (!e.button) startDrag("", () => send("drag"));
                  }}
                >
                  <GripVertical />
                </button>
              </>
            )}
          </div>
        );
      })}
      <Pager at={offset} total={results?.total ?? 0} step={30} turn={turn} />
    </>
  );
}
function status(j: Status) {
  set((s) => ({
    jobs: s.jobs.some((x) => x.id === j.id)
      ? s.jobs.map((x) => (x.id === j.id ? j : x))
      : [j, ...s.jobs].slice(0, 12),
  }));
}
function Jobs({ jobs }: { jobs: Status[] }) {
  return (
    <>
      <div className="tools">
        <Tool label="New operation" icon={Plus} active click={() => go("home")}>
          New
        </Tool>{" "}
        Recent jobs · {jobs.length}
      </div>
      <div className="results">
        {jobs.map((j) => (
          <div className="job" key={j.id}>
            <div className="tools">
              <strong className="caption">
                {names[j.op]} · {j.state}
              </strong>
              {j.done}/{j.total} · {j.percent}%
              {active(j) ? (
                <button
                  type="button"
                  onClick={() => void call({ op: "cancel", job: j.id }).catch(fail)}
                >
                  Cancel
                </button>
              ) : (
                <>
                  {j.state !== "complete" && (
                    <button
                      type="button"
                      onClick={() =>
                        void task(async () => {
                          await call({ op: "retry", job: j.id });
                        })
                      }
                    >
                      Retry
                    </button>
                  )}
                  <Tool
                    label="Dismiss job"
                    icon={X}
                    click={() =>
                      void call({ op: "dismiss", job: j.id })
                        .then(() => set((s) => ({ jobs: s.jobs.filter((x) => x.id !== j.id) })))
                        .catch(fail)
                    }
                  />
                </>
              )}
            </div>
            <progress value={j.percent} max={100} />
            {!active(j) && <Outputs job={j.id} />}
          </div>
        ))}
        {!jobs.length && <p>No recent jobs</p>}
      </div>
    </>
  );
}
export default function FileTools() {
  const [c] = useConfig();
  const { files, view, plan, choose, busy, jobs, error } = useTools();
  const jobsRequested = useData((s) => s.showJobs);
  useEffect(() => {
    if (jobsRequested) {
      go("jobs");
      useData.setState({ showJobs: false });
    }
  }, [jobsRequested]);
  const pending = useData((s) => s.toolRequest);
  const pick = useCallback(
    (ids?: string[], folders = false) =>
      task(async () => {
        if (!c) return;
        const next = await call<Input[] | null>({ op: "inputs", ids, folders });
        if (next?.length)
          set({
            files: next,
            view: "edit",
            plan: draft(c.options, actions(next)[0]),
            choose: false,
          });
      }),
    [c],
  );
  useEffect(() => {
    if (pending.length && c && !busy && useData.getState().toolRequest.length) {
      useData.setState({ toolRequest: [] });
      void pick(pending);
    }
  }, [c, busy, pending, pick]);
  useEffect(() => {
    let live = true;
    const off = subscribe<Status>("tools-status", status);
    call<Status[]>({ op: "jobs" })
      .then((jobs) => {
        if (live) set({ jobs });
      })
      .catch(fail);
    return () => {
      live = false;
      off();
    };
  }, []);
  const first = files[0];
  function run() {
    void task(async () => {
      const job = await call<Status | null>({
        op: "start",
        tokens: files.map((f) => f.token),
        plan,
        choose,
      });
      if (job) {
        go("jobs");
        if (plan.options.cleanup) {
          set({ files: [] });
          await call({ op: "inputs", ids: [], folders: false });
        }
      }
    });
  }
  const history = (
    <Tool label="Jobs" icon={History} click={() => go("jobs")}>
      {jobs.length || ""}
    </Tool>
  );
  return (
    <div className="hub file-tools">
      {error && (
        <button type="button" className="warning" onClick={() => set({ error: "" })}>
          {error} ×
        </button>
      )}
      {view === "jobs" ? (
        <Jobs jobs={jobs} />
      ) : view === "shelf" ? (
        <ShelfSelect pick={pick} />
      ) : view === "order" ? (
        <FileList files={files} />
      ) : view === "edit" && first ? (
        <>
          <div className="tools">
            <Tool label="Back" icon={ArrowLeft} click={() => go("home")} />
            <Thumb item={first} />
            <span className="caption">
              <strong title={first.name}>{first.name}</strong>
              <small>
                {first.kind === "folder" ? "Folder" : bytes(first.size)}
                {files.length > 1 && ` + ${files.length - 1} more`}
              </small>
            </span>
            <Tool icon={Layers} label="Manage inputs" click={() => go("order")}>
              {files.length}
            </Tool>
            {history}
          </div>
          <div className="results" key={plan.op}>
            <div className="row">
              Operation
              <select
                aria-label="Operation"
                value={plan.op}
                onChange={(e) => set({ plan: draft(plan.options, e.target.value as Op) })}
              >
                {actions(files).map((op) => (
                  <option key={op} value={op}>
                    {names[op]}
                  </option>
                ))}
              </select>
            </div>
            <Inspection
              key={first.token}
              item={first}
              extract={plan.op === "extract" && files.length === 1}
            />
            {["video", "frame", "soundtrack", "audio", "joinAudio"].includes(plan.op) && (
              <MediaFields plan={plan} update={(media) => update({ media })} />
            )}
            <Fields
              o={plan.options}
              plan={plan}
              update={update}
              change={(x) => update({ options: { ...plan.options, ...x } })}
            />
          </div>
          <div className="tools">
            <select
              aria-label="Save to"
              className="caption"
              value={choose ? "choose" : plan.options.beside ? "beside" : "folder"}
              onChange={(e) => {
                set({ choose: e.target.value === "choose" });
                update({ options: { ...plan.options, beside: e.target.value === "beside" } });
              }}
            >
              <option value="beside">Beside original</option>
              {c?.folder && <option value="folder">{c.folder}</option>}
              <option value="choose">Choose folder…</option>
            </select>
            <Tool icon={Play} active label="Run operation" click={run} disabled={busy}>
              {names[plan.op]}
            </Tool>
          </div>
        </>
      ) : (
        <>
          <div className="tools">
            <Tool
              icon={Plus}
              label="Choose files"
              active
              click={() => void pick()}
              disabled={!c || busy}
            >
              Files
            </Tool>
            <Tool
              icon={FolderPlus}
              label="Choose folders"
              click={() => void pick(undefined, true)}
              disabled={!c || busy}
            >
              Folders
            </Tool>
            <Tool icon={Layers} label="From shelf" click={() => go("shelf")}>
              Shelf
            </Tool>
            <span className="caption" />
            {history}
          </div>
          <div className="results families">
            {(
              [
                [Images, "Images", "Resize · Convert", "Compress · Strip"],
                [FileArchive, "Archives", "ZIP · GZIP", "Pack · Extract"],
                [FileText, "PDFs", "Merge · Split", "Reorder · Rotate"],
              ] as const
            ).map(([Icon, name, a, b]) => (
              <button
                type="button"
                key={String(name)}
                disabled={!c || busy}
                onClick={() => void pick()}
              >
                <Icon />
                <strong>{String(name)}</strong>
                <small>
                  {String(a)}
                  <br />
                  {String(b)}
                </small>
              </button>
            ))}
          </div>
          <div className="foot">
            <span>Drop files here · Originals stay intact</span>
            {first ? (
              <button type="button" onClick={() => go("edit")}>
                Resume · {files.length}
              </button>
            ) : (
              <span>Local only</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
