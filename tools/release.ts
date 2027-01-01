// One-command release: checks, build, version bump, commit, annotated tag, atomic push.
// Usage: pnpm release X.Y.Z [--dry-run]
// The tag push triggers .github/workflows/release.yml, which builds and publishes the zip.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const EXT_PKG = "apps/extension/package.json";
const REPO_URL = "https://github.com/nlqtrang/english-tool";

function fail(reason: string): never {
  console.error(`release: ${reason}`);
  process.exit(1);
}

/** Run a command without a shell; returns trimmed stdout. Exits on failure. */
function git(...args: string[]): string {
  const r = spawnSync("git", args, { encoding: "utf8" });
  if (r.status !== 0) fail(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim();
}

/** pnpm is pnpm.cmd on Windows; Node refuses to spawn .cmd without a shell. Arguments here are constants. */
function pnpm(...args: string[]): void {
  console.log(`> pnpm ${args.join(" ")}`);
  const r = spawnSync("pnpm", args, { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) fail(`pnpm ${args.join(" ")} failed; nothing was committed or tagged`);
}

/** Numeric per-part comparison (same rule as core compareVersions, re-implemented: core does not load here). */
function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const positional = args.filter((a) => a !== "--dry-run");
const version = positional[0];
if (positional.length !== 1 || version === undefined || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  fail("usage: pnpm release X.Y.Z [--dry-run]");
}
if (version.split(".").some((p) => Number(p) > 65535)) fail("each version part must be at most 65535 (Chrome manifest limit)");
const tag = `v${version}`;

const pkgText = readFileSync(EXT_PKG, "utf8");
const current = /"version":\s*"(\d+\.\d+\.\d+)"/.exec(pkgText)?.[1];
if (!current) fail(`cannot read version from ${EXT_PKG}`);
if (compareVersions(version, current) <= 0) fail(`${version} is not greater than current version ${current}`);

const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch !== "main") fail(`must be on main (on ${branch})`);
if (git("status", "--porcelain") !== "") fail("working tree is not clean");

git("fetch", "origin", "--tags");
if (git("rev-parse", "main") !== git("rev-parse", "origin/main")) fail("main is not equal to origin/main (pull or push first)");
if (git("tag", "--list", tag) !== "") fail(`tag ${tag} already exists locally`);
if (git("ls-remote", "--tags", "origin", `refs/tags/${tag}`) !== "") fail(`tag ${tag} already exists on origin`);

pnpm("-r", "typecheck");
pnpm("lint");
pnpm("-r", "build");

if (dryRun) {
  console.log(`\nDry run: checks and build passed. Would do:`);
  console.log(`  - set version ${current} -> ${version} in ${EXT_PKG}`);
  console.log(`  - git commit -m "release: ${tag}" (${EXT_PKG} only)`);
  console.log(`  - git tag -a ${tag} -m "${tag}"`);
  console.log(`  - git push --atomic origin main ${tag}`);
  console.log("Nothing was changed.");
  process.exit(0);
}

writeFileSync(EXT_PKG, pkgText.replace(/("version":\s*")\d+\.\d+\.\d+(")/, `$1${version}$2`));
git("add", "--", EXT_PKG);
git("commit", "-m", `release: ${tag}`, "--", EXT_PKG);
git("tag", "-a", tag, "-m", tag);
git("push", "--atomic", "origin", "main", tag);

console.log(`\nReleased ${tag}.`);
console.log(`Actions:  ${REPO_URL}/actions`);
console.log(`Releases: ${REPO_URL}/releases`);
