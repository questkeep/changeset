// @ts-check
// End-to-end tests of the command in throwaway git repositories.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "bin",
  "questkeep-changeset.mjs",
);

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, ...args) {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd,
    stdio: "ignore",
  });
}

/**
 * A git repository with the given files, committed; `tags` are added on that commit.
 * @param {Record<string, string>} files
 * @param {string[]} [tags]
 */
function repo(files, tags = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qk-changeset-"));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git(dir, "init", "-q");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", "init");
  for (const tag of tags) git(dir, "tag", tag);
  return dir;
}

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function run(cwd, ...args) {
  const r = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GITHUB_OUTPUT: "" },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/**
 * @param {string} bump
 * @param {string} body
 */
const changeset = (bump, body) => `---\nbump: ${bump}\n---\n${body}\n`;

test("add names the file by time and slug; status and check see it", () => {
  const dir = repo({ ".changeset/README.md": "ignored" }, ["v0.3.1"]);
  const added = run(dir, "add", "minor", "Add the dice.", "--slug", "random game");
  assert.equal(added.code, 0, added.err);
  const file = fs.readdirSync(path.join(dir, ".changeset")).find((f) => f !== "README.md") ?? "";
  assert.match(file, /^\d{14}-random-game\.md$/);
  assert.equal(
    fs.readFileSync(path.join(dir, ".changeset", file), "utf8"),
    changeset("minor", "Add the dice."),
  );
  const status = run(dir, "status");
  assert.match(status.out, /Current version \(latest v\* tag\): 0\.3\.1/);
  assert.match(status.out, /Next version: 0\.4\.0/);
  assert.equal(run(dir, "check").code, 0);
  assert.equal(run(dir, "dev-version").out.trim(), "0.4.0");
});

test("works from a subfolder of the project", () => {
  const dir = repo(
    { ".changeset/20260101000000-a.md": changeset("patch", "Fix."), "ui/x.txt": "" },
    ["v1.0.0"],
  );
  assert.match(run(path.join(dir, "ui"), "status").out, /Next version: 1\.0\.1/);
});

test("check fails on names without a timestamp and on a bad config", () => {
  const dir = repo({ ".changeset/first-release.md": changeset("minor", "First.") });
  const r = run(dir, "check");
  assert.equal(r.code, 1);
  assert.match(r.err, /first-release\.md/);
  assert.match(run(dir, "status").out, /Warning: not named/);

  const bad = repo({
    ".changeset/config.json": '{"versionFiles": [{"path": "x", "type": "yaml"}]}',
  });
  assert.match(run(bad, "check").err, /versionFiles\[0\]: 'type'/);
});

test("check fails on a malformed changeset", () => {
  const dir = repo({ ".changeset/20260101000000-a.md": "---\nbump: huge\n---\nx\n" });
  const r = run(dir, "check");
  assert.equal(r.code, 1);
  assert.match(r.err, /'bump' must be one of/);
});

test("plan writes notes and the consumed list; consume deletes exactly those", () => {
  const dir = repo(
    {
      ".changeset/20260102000000-b.md": changeset("patch", "Fix a crash."),
      ".changeset/20260101000000-a.md": changeset("minor", "Add GOG."),
      ".changeset/README.md": "keep",
    },
    ["v0.1.0"],
  );
  const out = path.join(dir, "out");
  const ghOutput = path.join(dir, "gh-output.txt");
  fs.writeFileSync(ghOutput, "");
  const r = spawnSync(process.execPath, [bin, "plan", "--out-dir", out, "--github-output"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, GITHUB_OUTPUT: ghOutput },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    fs.readFileSync(ghOutput, "utf8"),
    "has_release=true\ncurrent=0.1.0\nversion=0.2.0\n",
  );
  assert.equal(
    fs.readFileSync(path.join(out, "notes.md"), "utf8"),
    "### Minor changes\n\n- Add GOG.\n\n### Patch changes\n\n- Fix a crash.\n",
  );
  assert.equal(
    fs.readFileSync(path.join(out, "consumed.txt"), "utf8"),
    "20260101000000-a.md\n20260102000000-b.md\n",
  );

  // A changeset added after the plan stays.
  fs.writeFileSync(path.join(dir, ".changeset/20260103000000-c.md"), changeset("patch", "Later."));
  assert.equal(run(dir, "consume", "--list", path.join(out, "consumed.txt")).code, 0);
  assert.deepEqual(fs.readdirSync(path.join(dir, ".changeset")).toSorted(), [
    "20260103000000-c.md",
    "README.md",
  ]);
});

test("plan without changesets reports no release", () => {
  const dir = repo({});
  const ghOutput = path.join(dir, "gh-output.txt");
  fs.writeFileSync(ghOutput, "");
  spawnSync(
    process.execPath,
    [bin, "plan", "--out-dir", path.join(dir, "out"), "--github-output"],
    {
      cwd: dir,
      env: { ...process.env, GITHUB_OUTPUT: ghOutput },
    },
  );
  assert.equal(fs.readFileSync(ghOutput, "utf8"), "has_release=false\ncurrent=0.0.0\nversion=\n");
});

test("consume refuses paths and the README", () => {
  const dir = repo({ ".changeset/README.md": "x" });
  for (const name of ["../package.json", "README.md", "notes.txt"]) {
    fs.writeFileSync(path.join(dir, "list.txt"), `${name}\n`);
    const r = run(dir, "consume", "--list", path.join(dir, "list.txt"));
    assert.equal(r.code, 1, name);
    assert.match(r.err, /refusing/);
  }
});

test("version --write edits the configured files and skips missing optional ones", () => {
  const config = {
    versionFiles: [
      { path: "plugin.json", type: "json" },
      { path: "Cargo.toml", type: "toml", optional: true },
      { path: "Cargo.lock", type: "cargo-lock", optional: true },
      { path: "docs/ROADMAP.md", type: "roadmap" },
    ],
  };
  const dir = repo({
    ".changeset/config.json": JSON.stringify(config),
    "plugin.json": '{\n  "id": "x",\n  "version": "0.1.0"\n}\n',
    "docs/ROADMAP.md": "## Done in the next release\n\n- Thing\n",
  });
  const r = run(dir, "version", "--write", "0.2.0");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /updated {2}plugin\.json/);
  assert.match(r.out, /missing {4}Cargo\.toml \(optional\)/);
  assert.equal(
    fs.readFileSync(path.join(dir, "plugin.json"), "utf8"),
    '{\n  "id": "x",\n  "version": "0.2.0"\n}\n',
  );
  assert.equal(
    fs.readFileSync(path.join(dir, "docs/ROADMAP.md"), "utf8"),
    "## Done in v0.2\n\n- Thing\n",
  );
});

test("version --write fails without a config, on a missing required file and on a bad version", () => {
  const none = repo({ "plugin.json": '{"version": "0.1.0"}' });
  assert.match(run(none, "version", "--write", "1.0.0").err, /config\.json is missing/);

  const missing = repo({
    ".changeset/config.json": '{"versionFiles": [{"path": "plugin.json", "type": "json"}]}',
  });
  assert.match(run(missing, "version", "--write", "1.0.0").err, /plugin\.json does not exist/);
  assert.match(run(missing, "version", "--write", "v1.0.0").err, /not a valid X\.Y\.Z/);
});

test("unknown commands print the usage and fail", () => {
  const dir = repo({});
  const r = run(dir, "frobnicate");
  assert.equal(r.code, 1);
  assert.match(r.err, /usage: questkeep-changeset/);
  assert.equal(run(dir, "--help").code, 0);
});
