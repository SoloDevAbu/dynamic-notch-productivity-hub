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
// These locked subpackages share the license text in the named parent distribution.
// Require an exact version on both ends, including optional native build tools.
const parents = new Map([
  ["cargo:libappindicator-sys@0.9.0", "cargo:libappindicator@0.9.0"],
  ...["i686", "x86_64"].map((arch) => [
    "cargo:winapi-" + arch + "-pc-windows-gnu@0.4.0",
    "cargo:winapi@0.3.9",
  ]),
]);
for (const os of ["linux-x64", "darwin-arm64", "win32-x64"]) {
  const native = os === "linux-x64" ? os + "-gnu" : os === "win32-x64" ? os + "-msvc" : os;
  parents.set("npm:@esbuild/" + os + "@0.28.2", "npm:esbuild@0.28.2");
  parents.set("npm:@biomejs/cli-" + os + "@2.6.11", "npm:@biomejs/biome@2.6.11");
  parents.set("npm:@tauri-apps/cli-" + native + "@2.12.6", "npm:@tauri-apps/cli@2.12.6");
  parents.set("npm:@tailwindcss/oxide-" + native + "@4.3.5", "npm:tailwindcss@4.3.5");
}
parents.set("npm:@tailwindcss/oxide-wasm32-wasi@4.3.5", "npm:tailwindcss@4.3.5");
const supplemental = {};
const attribution = readFileSync("docs/THIRD_PARTY_LICENSES.md", "utf8");
function supplement(ref, source, body) {
  if (!body?.trim()) throw Error("Missing supplemental notice for " + ref);
  supplemental[ref] = source;
  const text = source + "\n\n" + body.trim();
  if (!notices.has(text)) notices.set(text, new Set());
  notices.get(text).add(ref);
}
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
    if (/^cargo:r-efi@(5\.3|7\.2)\.0$/.test(ref)) {
      const authors = readFileSync(join(dir, "AUTHORS"), "utf8");
      if (!authors.includes("AUTHORS-MIT:") || !authors.includes("COPYRIGHT:")) throw Error(ref);
      supplement(
        ref,
        "Crate AUTHORS (MIT option)",
        authors.split("AUTHORS-ASL:")[0] + "COPYRIGHT:" + authors.split("COPYRIGHT:")[1],
      );
    } else if (ref === "cargo:file_icon_provider@1.0.3" || ref === "npm:stackback@0.0.2") {
      // No standalone license upstream. Keep the distinction explicit for legal review.
      const isStack = name === "stackback";
      const mit = attribution
        .split("## Additional attribution")[1]
        .split("The Servo Project")[0]
        .trim();
      const v8 = isStack
        ? readFileSync(join(dir, "formatstack.js"), "utf8").split("function FormatStackTrace")[0]
        : "";
      if (isStack && !v8.includes("Copyright 2012")) throw Error(ref);
      supplement(
        ref,
        "Supplemental MIT text based on manifest. No standalone file in package.",
        isStack
          ? "stackback by Roman Shtylman\n" +
              mit.slice(mit.indexOf("Permission is hereby")) +
              "\n\n" +
              v8
          : mit,
      );
    } else if (ref === "cargo:selectors@0.38.0" || ref === "cargo:selectors@0.41.0") {
      const css = packages.find((p) => p.name === "cssparser" && p.version === "0.38.0");
      const mpl = readFileSync(join(dirname(css.manifest_path), "LICENSE"), "utf8");
      if (!mpl.startsWith("Mozilla Public License Version 2.0")) throw Error(ref);
      supplement(
        ref,
        "Servo Project Developers. Standard MPL 2.0 text from cssparser 0.38.0 LICENSE",
        mpl,
      );
    } else if (!extra) missing.push(ref);
    else {
      supplemental[ref] = extra.sources;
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
for (const ref of [...missing]) {
  const parent = parents.get(ref);
  if (!parent) continue;
  const entries = [...notices].filter(([, refs]) => refs.has(parent));
  if (!entries.length) continue;
  for (const [, refs] of entries) refs.add(ref);
  supplemental[ref] = "Parent distribution " + parent;
  missing.splice(missing.indexOf(ref), 1);
}
mkdirSync("reports", { recursive: true });
mkdirSync("src-tauri/notices", { recursive: true });
const inventory = components.map((c) => c["bom-ref"] + " " + c.licenses[0].expression).sort();
writeFileSync(
  "reports/sbom.cdx.json",
  JSON.stringify({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1, components }, null, 2),
);
writeFileSync(
  "reports/licenses.json",
  JSON.stringify({ inventory, missing, rejected, supplemental }, null, 2),
);
const sections = [
  inventory.join("\n"),
  "Supplemental sources by package\n" +
    Object.entries(supplemental)
      .map(([ref, src]) => ref + " — " + src)
      .sort()
      .join("\n"),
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
  "with no license coverage (including supplemental notices),",
  rejected.length,
  "unapproved expressions",
);
if (missing.length) throw Error("Unresolved notices: " + missing.join(", "));
if (rejected.length) throw Error(rejected.join(", "));
