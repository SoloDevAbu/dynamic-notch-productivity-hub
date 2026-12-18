import type { Request, Session, Snapshot } from "../live/api";
import defaults from "../live/defaults.json";
import { engine } from "../engine/state";
import { drop, mockShelf } from "./mock";
import alpine from "./alpine.webp";
const fixture = localStorage.getItem("live-fixture") === "test";
let sessions: Session[] = fixture
  ? [
      {
        id: "a",
        source: "Music",
        title: "Distant Light",
        artist: "Atlas Park",
        album: "Above the Snow",
        art: "test-art",
        playing: true,
        controls: [
          "play",
          "pause",
          "open",
          "previous",
          "next",
          "shuffle",
          "repeat",
          "seek",
          "volume",
        ],
        duration: 236000,
        position: 67000,
        volume: 64,
      },
      { id: "b", source: "VLC", title: "Northern Sky", playing: false, controls: ["play", "open"] },
    ]
  : [];
const state: Snapshot = {
  prefs: { ...defaults, ...JSON.parse(localStorage.getItem("live-prefs") ?? "{}") },
  folders: [],
  history: fixture
    ? [
        { id: "1", name: "Summit.png", size: 794312 },
        { id: "2", name: "Brief.pdf", size: 168903 },
      ]
    : [],
  media: null,
  downloads: null,
};
let issue = "";
let active = fixture
  ? [
      { id: "d1", name: "Field recordings.zip", size: 74000000, rate: 1290000 },
      { id: "d2", name: "Final cut.mp4", size: 38000000 },
    ]
  : [];
const listeners = new Set<(s: Snapshot) => void>();
function snapshot() {
  state.media = state.prefs.media
    ? { sessions, message: issue || (!fixture ? "Native players require the desktop app" : "") }
    : null;
  state.downloads = state.prefs.downloads ? { active, issue: !fixture } : null;
  return structuredClone(state);
}
function publish() {
  for (const l of listeners) l(snapshot());
}
export function connect(receive: (s: Snapshot) => void) {
  listeners.add(receive);
  function event(e: Event) {
    const d = (e as CustomEvent).detail;
    if (d.sessions) sessions = d.sessions;
    if (d.active) active = d.active;
    if (d.issue !== undefined) issue = d.issue;
    if (d.notice)
      engine.present({
        ...d.notice,
        progress: d.notice.progress ?? 100,
        priority: d.notice.priority ?? 4,
        expires: Date.now() + 4500,
      });
    else publish();
  }
  if (fixture) window.addEventListener("live-test", event);
  return () => {
    listeners.delete(receive);
    window.removeEventListener("live-test", event);
  };
}
export async function simulate(r: Request) {
  switch (r.op) {
    case "init":
      return snapshot();
    case "configure":
      Object.assign(state.prefs, r.patch);
      localStorage.setItem("live-prefs", JSON.stringify(state.prefs));
      break;
    case "clear":
      state.history = [];
      break;
    case "art":
      return fixture ? { url: alpine, accent: "#9dd9ff" } : null;
    case "file": {
      const item = state.history.find((i) => i.id === r.id);
      if (!item || !fixture) throw Error("Desktop only");
      if (r.action === "shelf" || r.action === "tools") {
        await drop([new File(["sample"], item.name)]);
        return {
          added: 1,
          failed: 0,
          ids: mockShelf()
            .filter((row) => row.title === item.name)
            .map((row) => row.id),
        };
      }
      break;
    }
    case "control": {
      const s = sessions.find((s) => s.id === r.id);
      if (!s?.controls.includes(r.action)) throw Error("Unsupported");
      switch (r.action) {
        case "pause":
        case "play":
          s.playing = r.action === "play";
          break;
        case "next":
        case "previous":
          s.title = r.action === "next" ? "Afterglow" : "Distant Light";
          break;
        case "seek":
          s.position = r.value;
          break;
        case "volume":
          s.volume = r.value;
          break;
        case "repeat":
          s.repeat = r.value;
          break;
        case "shuffle":
          s.shuffle = Boolean(r.value);
      }
      break;
    }
    case "folder":
      if (fixture) state.folders.push("Test folder");
      else throw Error("Desktop only");
      break;
    case "remove":
      state.folders.splice(r.index, 1);
      break;
  }
  publish();
}
