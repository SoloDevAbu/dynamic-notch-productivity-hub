import {
  Download,
  FileArchive,
  File,
  FileImage,
  FileText,
  ArrowUpRight,
  FolderOpen,
  FolderPlus,
  Files,
} from "lucide-react";
import { useLive, configure, send } from "./api";
import { bytes } from "../hub/api";
import { visible } from "../settings/model";
import { useHub } from "../engine/state";
import "./live.css";
const icon = (name: string) =>
  /\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(name)
    ? FileImage
    : /\.(pdf|txt)$/i.test(name)
      ? FileText
      : /\.(zip|gz)$/i.test(name)
        ? FileArchive
        : File;
export default function Downloads() {
  const downloads = useLive((s) => s.downloads),
    prefs = useLive((s) => s.prefs),
    history = useLive((s) => s.history);
  const widgets = visible(useHub((s) => s.settings));
  const active = downloads?.active ?? [];
  return (
    <div className="hub live">
      {!prefs.downloads && (
        <div className="quiet">
          <Download />
          <strong>Follow local downloads</strong>Watch temporary files in your Downloads folder.
          <button type="button" onClick={() => configure({ downloads: true })}>
            Enable monitoring
          </button>
        </div>
      )}
      {downloads?.issue && (
        <div className="foot">
          Check monitored folders and access.
          <button type="button" onClick={() => send({ op: "retry" })}>
            Retry
          </button>
        </div>
      )}
      {(prefs.downloads || history.length > 0) && (
        <div className="results">
          {prefs.downloads && (
            <>
              <div className="group-title">In progress · {active.length}</div>
              {!active.length && <p className="muted">Waiting for a supported temporary file</p>}
              {active.map((item) => (
                <div className="transfer" key={item.id}>
                  <Download />
                  <div className="caption">
                    <strong>{item.name}</strong>
                    {prefs.transfer && (
                      <small>
                        {item.size ? `${bytes(item.size)} written` : "Size unknown"}
                        {item.rate ? ` · ${bytes(item.rate)}/s` : ""} · Total unknown
                      </small>
                    )}
                  </div>
                  {prefs.transfer && <span className="unmeasured" title="Progress unavailable" />}
                </div>
              ))}
            </>
          )}
          <div className="foot">
            Completed · {history.length}
            <button type="button" disabled={!history.length} onClick={() => send({ op: "clear" })}>
              Clear history
            </button>
          </div>
          {history.map(({ name, id, size }) => {
            const Icon = icon(name);
            const button = (action: string, label: string, Glyph: typeof File) => (
              <button
                type="button"
                aria-label={`${label} ${name}`}
                title={label}
                onClick={() => send({ op: "file", action, id })}
              >
                <Glyph />
              </button>
            );
            return (
              <div key={id} className="transfer">
                <Icon />
                <div className="caption">
                  <strong>{name}</strong>
                  <small>{bytes(size)}</small>
                </div>
                {button("open", "Open", ArrowUpRight)}
                {button("reveal", "Reveal", FolderOpen)}
                {widgets.includes("shelf") && button("shelf", "Add to shelf", FolderPlus)}
                {widgets.includes("tools") &&
                  /\.(pdf|zip|gz|png|jpe?g|webp|gif|bmp|tiff?)$/i.test(name) &&
                  button("tools", "Process", Files)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
