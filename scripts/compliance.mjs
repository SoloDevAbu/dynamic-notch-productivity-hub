// Build-time only. Include all resolved crates and installed JS dependencies, even build tools.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
function json(file, ...args) {
  return JSON.parse(
    execFileSync(file, args, {
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      shell: process.platform === "win32" && file === "pnpm",
    }),
  );
}
const packages = json(
  "cargo",
  "metadata",
  "--manifest-path",
  "src-tauri/Cargo.toml",
  "--format-version",
  "1",
  "--locked",
).packages;
const licenses = json("pnpm", "licenses", "list", "--json");
const upstream = JSON.parse(readFileSync("scripts/upstream-licenses.json", "utf8"));
const components = [],
  notices = new Map(),
  missing = [],
  rejected = [];
const allowed = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "ISC",
  "MIT-0",
  "CC0-1.0",
  "CC-BY-4.0",
  "MPL-2.0",
  "Zlib",
  "BSL-1.0",
  "BlueOak-1.0.0",
  "Unicode-3.0",
  "Unlicense",
  "Apache-2.0 WITH LLVM-exception",
]);
function add(type, name, version, license, dir) {
  const ref = type + ":" + name + "@" + version;
  const expression = (license || "UNKNOWN").replace(/\s*\/\s*/g, " OR ");
  // r-efi explicitly offers MIT as an alternative.
  if (
    !(name === "r-efi" && expression === "MIT OR Apache-2.0 OR LGPL-2.1-or-later") &&
    expression
      .replace(/[()]/g, "")
      .split(/ (?:AND|OR) /)
      .some((id) => !allowed.has(id))
  )
    rejected.push(ref + " " + expression);
  components.push({ type: "library", "bom-ref": ref, name, version, licenses: [{ expression }] });
  let found = false;
  for (const file of readdirSync(dir).sort()) {
    if (!/^(licen[sc]es?|copying|notice|copyright|unlicense)(\.|-|_|$)/i.test(file)) continue;
    const path = join(dir, file);
    if (!statSync(path).isFile()) continue;
    const content = readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim();
    if (!content) continue;
    if (!notices.has(content)) notices.set(content, new Set());
    notices.get(content).add(ref);
    if (!/^notice/i.test(file)) found = true;
  }
  if (!found) {
    const extra = upstream.find((v) => v.packages.includes(ref));
    if (!extra) missing.push(ref);
    else {
      const body = extra.sources.join("\n") + "\n\n" + extra.text;
      if (!notices.has(body)) notices.set(body, new Set());
      notices.get(body).add(ref);
    }
  }
}
for (const p of packages)
  if (p.source) add("cargo", p.name, p.version, p.license, dirname(p.manifest_path));
for (const group of Object.values(licenses))
  for (const entry of group)
    for (const dir of entry.paths) {
      const { name, version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      add("npm", name, version, entry.license, dir);
    }
mkdirSync("reports", { recursive: true });
mkdirSync("src-tauri/notices", { recursive: true });
const inventory = components.map((c) => c["bom-ref"] + " " + c.licenses[0].expression).sort();
writeFileSync(
  "reports/sbom.cdx.json",
  JSON.stringify({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1, components }, null, 2),
);
writeFileSync("reports/licenses.json", JSON.stringify({ inventory, missing, rejected }, null, 2));
const sections = [
  inventory.join("\n"),
  "Additional attributions and licenses\n" + readFileSync("docs/THIRD_PARTY_LICENSES.md", "utf8"),
  ...Array.from(notices, ([body, refs]) => [...refs].sort().join(", ") + "\n\n" + body),
];
// Tauri watches notices/. Always run the audit, but preserve the mtime for identical bytes.
const noticeFile = "src-tauri/notices/THIRD-PARTY.txt";
const notice = Buffer.from(sections.join("\n\n----------------\n"));
const previous = lstatSync(noticeFile, { throwIfNoEntry: false });
if (previous && !previous.isFile()) throw Error("Unexpected notice file type");
if (!previous || !readFileSync(noticeFile).equals(notice)) writeFileSync(noticeFile, notice);
console.log(
  components.length,
  "packages,",
  missing.length,
  "with no collected license file,",
  rejected.length,
  "unapproved expressions",
);
if (rejected.length) throw Error(rejected.join(", "));
