import { useRef, useState } from "react";
import {
  ArrowUpRight,
  FileArchive,
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Copy,
  FolderOpen,
  FileQuestion,
  FolderInput,
} from "lucide-react";
import { visible } from "../settings/model";
import { openTools } from "../hub/api";
import { useHub, engine } from "../engine/state";
import {
  request,
  useData,
  usePage,
  configure,
  bytes,
  failure,
  added,
  startDrag,
  notify,
  type Item,
  type Added,
} from "../hub/api";
import { SearchBox, Pages, Tool, Clear, Menu, More, PinItem, Thumb } from "../hub/ui";

function Badge({ item }: { item: Item }) {
  const show = useData((s) => s.prefs.shelf.thumbnails);
  const Icon = item.missing
    ? FileQuestion
    : item.kind === "folder"
      ? Folder
      : item.kind === "zip"
        ? FileArchive
        : FileText;
  const icon = <Icon size={22} />;
  return (
    <span className="tile" data-kind={item.kind}>
      {show && !item.missing && ["png", "webp", "jpg", "jpeg", "gif"].includes(item.kind) ? (
        <Thumb item={item} module="shelf" fallback={icon} />
      ) : (
        icon
      )}
    </span>
  );
}
export default function Shelf() {
  const [q, setQ] = useState("");
  const [menu, set] = useState<Item>();
  const { grid, sort, managed } = useData((s) => s.prefs.shelf);
  const tools = useHub((s) => visible(s.settings).includes("tools"));
  const dropped = useData((s) => s.dropped);
  const page = usePage("shelf", q);
  const selection = page.items.filter((i) => dropped.includes(i.id));
  const hint =
    selection.length !== dropped.length
      ? ""
      : selection.every((i) => /^(png|jpeg|jpg|webp|tiff?|bmp|gif)$/.test(i.kind))
        ? "Resize or convert"
        : selection.every((i) => i.kind === "pdf")
          ? dropped.length > 1
            ? "Merge PDFs"
            : "Split or rotate"
          : selection.every((i) => i.kind === "zip" || i.kind === "gz")
            ? "Extract"
            : "Create ZIP";
  const drag = useRef<{ x: number; y: number; started: boolean } | null>(null);
  function pick(folders: boolean) {
    const release = engine.hold();
    request<Added | null>({ op: "pick", folders }).then(added).catch(failure).finally(release);
  }
  function file(item: Item, action: string) {
    set(undefined);
    if (item.missing) return notify("File unavailable");
    if (action === "copy")
      request({ op: "copy", module: "shelf", id: item.id })
        .then(() => notify("Path copied"))
        .catch(failure);
    else request({ op: "file", id: item.id, action }).catch(failure);
  }
  return (
    <div className="hub shelf">
      <div className="tools">
        <SearchBox label="Search files" q={q} set={setQ} />
        <select
          aria-label="Sort files"
          value={sort}
          onChange={(e) => void configure("shelf", { sort: e.target.value })}
        >
          <option value="created">Recent</option>
          <option value="title">Name</option>
          <option value="size">Size</option>
        </select>
        <Tool
          label={grid ? "List view" : "Grid view"}
          icon={grid ? List : LayoutGrid}
          click={() => void configure("shelf", { grid: !grid })}
        />
        <Clear module="shelf" />
        <Tool icon={FolderPlus} label="Add folders" click={() => pick(true)} />
        <Tool icon={Plus} label="Add files" active click={() => pick(false)}>
          Add
        </Tool>
      </div>
      <div className={grid ? "results cards" : "results"}>
        {page.items.map((item) => (
          <div key={item.id} className="entry">
            <button
              onContextMenu={(e) => {
                e.preventDefault();
                set(item);
              }}
              type="button"
              className="primary"
              title={item.title}
              onPointerDown={(e) => {
                drag.current = null;
                if (e.button === 0 && !item.missing) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { x: e.clientX, y: e.clientY, started: false };
                }
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (
                  d &&
                  !d.started &&
                  e.buttons === 1 &&
                  Math.hypot(d.x - e.clientX, d.y - e.clientY) > 6
                ) {
                  d.started = true;
                  startDrag(item.id);
                }
              }}
              onClick={(e) => {
                if (!e.detail || !drag.current?.started) file(item, "open");
              }}
            >
              <Badge item={item} />
              <span className="caption">
                <strong>{item.title}</strong>
                <small>
                  {item.missing
                    ? "Unavailable"
                    : item.kind.toUpperCase() +
                      (item.kind === "folder" && !item.size ? "" : ` · ${bytes(item.size)}`) +
                      (item.managed ? " · Copy" : "")}
                </small>
              </span>
            </button>
            <PinItem module="shelf" item={item} />
            <More open={() => set(item)} />
          </div>
        ))}
        {!page.total && (
          <div className="nothing">
            <FolderInput />
            {q ? "No matching files" : "Drop files or folders here"}
          </div>
        )}
      </div>
      <div className="foot">
        <span>
          {page.total} {page.total === 1 ? "item" : "items"}
        </span>
        <Pages page={page} />
        {tools && dropped.length ? (
          <button type="button" className="notice" onClick={() => openTools(dropped)}>
            File tools · {dropped.length} selected
            {hint && <span className="notice"> · {hint}</span>}
          </button>
        ) : (
          <span>{managed ? "Managed copies" : "References"} · Drag in or out</span>
        )}
      </div>
      {menu && (
        <Menu module="shelf" item={menu} close={() => set(undefined)}>
          {tools && !menu.missing && (
            <button
              type="button"
              onClick={() => {
                set(undefined);
                openTools([menu.id]);
              }}
            >
              <FileArchive />
              Quick File Tools
            </button>
          )}
          <button type="button" onClick={() => file(menu, "open")}>
            <ArrowUpRight />
            Open
          </button>
          <button type="button" onClick={() => file(menu, "reveal")}>
            <FolderOpen />
            Reveal in folder
          </button>
          <button type="button" onClick={() => file(menu, "copy")}>
            <Copy />
            Copy path
          </button>
        </Menu>
      )}
    </div>
  );
}
