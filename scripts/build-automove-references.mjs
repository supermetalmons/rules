import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { buildSync } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const base = "09891432ace38bd759053b72214ad07f3e0b4e52";
const { candidate } = JSON.parse(
  readFileSync(join(root, "test-data/automove-decisions/v22/manifest.json"), "utf8"),
);
const archive = execFileSync("git", ["archive", base, "src"], { cwd: root });
mkdirSync(join(root, "target"), { recursive: true });
const output = mkdtempSync(join(root, "target/automove-references-"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const version of ["v21", "v22"]) {
  const dir = join(output, version);
  mkdirSync(dir);
  execFileSync("tar", ["-x", "-C", dir], { input: archive });
  if (version === "v22") {
    execFileSync(
      "git",
      [
        "apply",
        "--no-index",
        "--directory=" + relative(root, dir),
        "docs/archive/automove-evidence/v22.patch",
      ],
      { cwd: root },
    );
    const source = join(dir, "src");
    const files = readdirSync(source, { recursive: true })
      .filter((path) => path.endsWith(".ts"))
      .sort();
    const contents = files.map(
      (path) => `${sha256(readFileSync(join(source, path)))}  ${path}\n`,
    );
    assert.equal(sha256(contents.join("")), candidate.sourceTreeSha256);
  }
  buildSync({
    absWorkingDir: dir,
    entryPoints: ["src/entrypoints/mons-rules.ts", "src/entrypoints/rules.ts"],
    outdir: dir,
    bundle: true,
    splitting: true,
    chunkNames: "rules-core",
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    keepNames: true,
    legalComments: "none",
  });
  const entry = readFileSync(join(dir, "mons-rules.js"), "utf8");
  const shared = readFileSync(join(dir, "rules-core.js"), "base64");
  const snapshot = entry.replace(
    "./rules-core.js",
    `data:text/javascript;base64,${shared}`,
  );
  const expected =
    version === "v22" ? candidate.publicBundleSha256 : candidate.baselineBundleSha256;
  assert.equal(sha256(snapshot), expected, `Unexpected ${version} bundle`);
}

console.log(output);
