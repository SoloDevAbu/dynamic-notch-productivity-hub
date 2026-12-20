// The cache contains only native debug dependencies and Cargo downloads.
// Cargo still checks the lockfile and fingerprints. No fallback to another toolchain.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";

export function key(target, rust, env) {
  assert(target && env.INPUTS && rust.includes(`host: ${target}`));
  const fields = [
    "INPUTS",
    "ImageOS",
    "ImageVersion",
    "RUSTFLAGS",
    "RUSTDOCFLAGS",
    "CARGO_ENCODED_RUSTFLAGS",
    "CC",
    "CXX",
    "SDKROOT",
    "MACOSX_DEPLOYMENT_TARGET",
  ];
  return createHash("sha256")
    .update(
      JSON.stringify([target, rust, "debug+clippy+smoke", ...fields.map((k) => env[k] ?? "")]),
    )
    .digest("hex");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(
    key(process.argv[2], execFileSync("rustc", ["-vV"], { encoding: "utf8" }), process.env),
  );
}
