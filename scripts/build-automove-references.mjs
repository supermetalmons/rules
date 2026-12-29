import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { buildSync } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const base = "09891432ace38bd759053b72214ad07f3e0b4e52";
const release = "1d55885d03b2406704723d6a315342776e69a8b3";
const { candidate } = JSON.parse(
  readFileSync(join(root, "test-data/automove-decisions/v22/manifest.json"), "utf8"),
);
const references = [
  { version: "v21", commit: base, bundle: candidate.baselineBundleSha256 },
  {
    version: "v22",
    commit: base,
    bundle: candidate.publicBundleSha256,
    tree: candidate.sourceTreeSha256,
  },
  {
    version: "0.4.13",
    commit: release,
    bundle: "d307b30b4310f4238b086c987f696e61b99f79f30062652b08d9d2662c0f48ed",
  },
  {
    version: "v23",
    commit: release,
    bundle: "ed0e426ee94f06d238e6656238052a36de866fc5aec09b526a69dce9be4f6ad8",
    tree: "3465b5d04b56ba2d1f72051d2622b817a3ad73b14f5b37ff31941451351f5695",
  },
  {
    version: "0.4.15",
    commit: "45c4d26694b1a93b0ca99999554260f3490e4285",
    bundle: "9914a1056614ea5eedea464a956c61d21e8b816ea571fe6ddfde154cf7a94be4",
  },
];
mkdirSync(join(root, "target"), { recursive: true });
const output = mkdtempSync(join(root, "target/automove-references-"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const { version, commit, bundle, tree } of references) {
  const archive = execFileSync("git", ["archive", commit, "src"], { cwd: root });
  const dir = join(output, version);
  mkdirSync(dir);
  execFileSync("tar", ["-x", "-C", dir], { input: archive });
  if (tree) {
    execFileSync(
      "git",
      [
        "apply",
        "--no-index",
        "--directory=" + relative(root, dir),
        `docs/archive/automove-evidence/${version}.patch`,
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
    assert.equal(sha256(contents.join("")), tree, `Unexpected ${version} sources`);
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
  assert.equal(sha256(snapshot), bundle, `Unexpected ${version} bundle`);
}

console.log(output);
