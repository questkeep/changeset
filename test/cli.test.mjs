// @ts-check
// End-to-end tests of the command in throwaway git repositories.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import http from "node:http";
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
 * The environment of the command: without the GitHub variables of a CI run (repository, token), so
 * the throwaway repositories are not linked to it.
 */
const ENV = {
  ...process.env,
  GITHUB_REPOSITORY: "",
  GITHUB_TOKEN: "",
  GH_TOKEN: "",
  GITHUB_SERVER_URL: "",
};

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function run(cwd, ...args) {
  const r = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...ENV, GITHUB_OUTPUT: "" },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/**
 * @param {string} bump
 * @param {string} body
 * @param {string} [type]
 */
const changeset = (bump, body, type = "fix") => `---\nbump: ${bump}\ntype: ${type}\n---\n${body}\n`;

test("add names the file by time and slug; status and check see it", () => {
  const dir = repo({ ".changeset/README.md": "ignored" }, ["v0.3.1"]);
  const added = run(dir, "add", "minor", "feat", "Add the dice.", "--slug", "random game");
  assert.equal(added.code, 0, added.err);
  const file = fs.readdirSync(path.join(dir, ".changeset")).find((f) => f !== "README.md") ?? "";
  assert.match(file, /^\d{14}-random-game\.md$/);
  assert.equal(
    fs.readFileSync(path.join(dir, ".changeset", file), "utf8"),
    changeset("minor", "Add the dice.", "feat"),
  );
  const status = run(dir, "status");
  assert.match(status.out, /Current version \(latest v\* tag\): 0\.3\.1/);
  assert.match(status.out, /Next version: 0\.4\.0/);
  assert.equal(run(dir, "check").code, 0);
  assert.equal(run(dir, "dev-version").out.trim(), "0.4.0");
});

/** A project extension: a `plugins` list that moves a change to a part of its own, tagged. */
const EXTENSION = `
const KINDS = { store: "Store", theme: "Theme" };
export default {
  attributes: {
    plugins: {
      description: "<store,theme>",
      parse(value) {
        const items = value.replace(/^\\[(.*)\\]$/, "$1").split(",").map((v) => v.trim()).filter(Boolean);
        for (const item of items) if (!(item in KINDS)) throw new Error("unknown kind '" + item + "'");
        return Object.keys(KINDS).filter((k) => items.includes(k));
      },
      format: (kinds) => "[" + kinds.join(", ") + "]",
    },
  },
  parts: [{ id: "plugins", heading: "For plugin authors" }],
  part: (c) => (c.attributes.plugins ? "plugins" : undefined),
  bullet: (text, c) =>
    c.attributes.plugins ? "[" + c.attributes.plugins.map((k) => KINDS[k]).join(", ") + "] " + text : text,
};
`;

test("an extension adds an attribute to add, status, check and the notes", () => {
  const dir = repo({
    ".changeset/config.json": JSON.stringify({ extensions: ["tools/changeset-ext.mjs"] }),
    "tools/changeset-ext.mjs": EXTENSION,
  });
  const added = run(
    dir,
    "add",
    "patch",
    "breaking",
    "--plugins",
    "theme,store",
    "Refuse http.",
    "--slug",
    "a",
  );
  assert.equal(added.code, 0, added.err);
  const file = fs.readdirSync(path.join(dir, ".changeset")).find((f) => f.endsWith("-a.md")) ?? "";
  assert.equal(
    fs.readFileSync(path.join(dir, ".changeset", file), "utf8"),
    "---\nbump: patch\ntype: breaking\nplugins: [store, theme]\n---\nRefuse http.\n",
  );
  fs.writeFileSync(
    path.join(dir, ".changeset/20200101000000-b.md"),
    changeset("minor", "Add GOG.", "feat"),
  );
  assert.match(run(dir, "status").out, /\[patch breaking plugins=\[store, theme\]\]/);
  assert.equal(run(dir, "check").code, 0);
  const out = path.join(dir, "notes.md");
  const notes = run(dir, "notes", "--out", out);
  assert.equal(notes.code, 0, notes.err);
  assert.equal(
    fs.readFileSync(out, "utf8"),
    "### ✨ New features\n\n- Add GOG.\n\n### For plugin authors\n\n#### ⚠️ Breaking changes\n\n- [Store, Theme] Refuse http.\n",
  );
  assert.match(
    run(dir, "add", "patch", "fix", "--plugins", "game", "Fix it.").err,
    /--plugins: unknown kind 'game'/,
  );
  assert.match(
    run(dir, "add", "patch", "fix", "--plugin", "store", "Fix it.").err,
    /unknown option --plugin;.*\[--plugins <store,theme>\]/,
  );
  fs.writeFileSync(
    path.join(dir, ".changeset/20200101000001-c.md"),
    "---\nbump: patch\ntype: fix\nplugins: [x]\n---\nx\n",
  );
  assert.match(run(dir, "check").err, /20200101000001-c\.md: 'plugins': unknown kind 'x'/);
});

test("add refuses a missing type; without extensions an attribute is unknown", () => {
  const dir = repo({});
  assert.match(run(dir, "add", "patch", "Fix it.").err, /usage: add/);
  fs.mkdirSync(path.join(dir, ".changeset"));
  fs.writeFileSync(
    path.join(dir, ".changeset/20200101000000-a.md"),
    "---\nbump: patch\ntype: fix\nplugins: [store]\n---\nx\n",
  );
  assert.match(run(dir, "check").err, /unknown header key 'plugins'/);
});

test("a missing, broken or outside extension fails every command", () => {
  const missing = repo({ ".changeset/config.json": JSON.stringify({ extensions: ["nope.mjs"] }) });
  assert.match(run(missing, "status").err, /the extension nope\.mjs does not exist/);
  const broken = repo({
    ".changeset/config.json": JSON.stringify({ extensions: ["e.mjs"] }),
    "e.mjs": "export default { parts: 1 };",
  });
  assert.match(run(broken, "check").err, /e\.mjs: 'parts' must be an array/);
  const outside = repo({
    ".changeset/config.json": JSON.stringify({ extensions: ["../e.mjs"] }),
  });
  assert.match(run(outside, "check").err, /extensions\[0\] must be the relative path/);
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

  const untyped = repo({ ".changeset/20260101000000-a.md": "---\nbump: patch\n---\nx\n" });
  assert.match(run(untyped, "check").err, /'type' must be one of/);
});

/**
 * Runs the command without blocking, so a server in this process can answer it.
 * @param {string} cwd
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @returns {Promise<{ code: number | null, out: string, err: string }>}
 */
function runAsync(cwd, args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd, env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

test("notes name the commits and pull requests that wrote a changeset's text, following renames", async () => {
  const dir = repo({ ".changeset/20260101000000-old-name.md": changeset("patch", "Fix.") });
  /**
   * @param {string} name
   * @param {string} message
   */
  const commitAs = (name, message) =>
    execFileSync(
      "git",
      ["-c", `user.name=${name}`, "-c", "user.email=x@example.com", "commit", "-q", "-am", message],
      { cwd: dir },
    );
  git(dir, "mv", ".changeset/20260101000000-old-name.md", ".changeset/20260101000000-new.md");
  commitAs("Rena", "rename");
  fs.writeFileSync(
    path.join(dir, ".changeset/20260101000000-new.md"),
    changeset("patch", "Fix it."),
  );
  commitAs("Edi", "edit");
  // Only the header changes: this commit does not count.
  fs.writeFileSync(
    path.join(dir, ".changeset/20260101000000-new.md"),
    changeset("minor", "Fix it.", "improve"),
  );
  commitAs("Headi", "retype");
  fs.writeFileSync(path.join(dir, "other.txt"), "x");
  git(dir, "add", "other.txt");
  commitAs("Nobody", "unrelated");
  const shas = execFileSync("git", ["log", "--format=%H"], { cwd: dir, encoding: "utf8" })
    .trim()
    .split("\n")
    .toReversed();
  // The rename and the header-only change are left out.
  const [initial = "", , edited = ""] = shas;

  /** @type {unknown[]} */
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      requests.push({ auth: req.headers.authorization, ...JSON.parse(body) });
      // The first commit came in with pull request 7, the edit has no pull request.
      const pr = { nodes: [{ number: 7, url: "https://github.com/o/r/pull/7", merged: true }] };
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          data: {
            repository: {
              c0: { author: { user: { login: "init-er" } }, associatedPullRequests: pr },
              c1: { author: { user: null }, associatedPullRequests: { nodes: [] } },
            },
          },
        }),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(null)));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    const out = path.join(dir, "notes.md");
    const r = await runAsync(dir, ["notes", "--out", out], {
      ...ENV,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_TOKEN: "secret",
      GITHUB_GRAPHQL_URL: `http://127.0.0.1:${port}/graphql`,
    });
    assert.equal(r.code, 0, r.err);
    assert.equal(
      fs.readFileSync(out, "utf8"),
      `### 💎 Improvements\n\n- Fix it. ([#7](https://github.com/o/r/pull/7), [\`${edited.slice(0, 7)}\`](https://github.com/o/r/commit/${edited})) by @init-er, Edi\n`,
    );
    assert.equal(requests.length, 1);
    const request = /** @type {{ auth: string, query: string, variables: unknown }} */ (
      requests[0]
    );
    assert.equal(request.auth, "bearer secret");
    assert.deepEqual(request.variables, { owner: "o", name: "r" });
    assert.deepEqual(
      [...request.query.matchAll(/oid: "([0-9a-f]+)"/g)].map((m) => m[1]),
      [initial, edited],
    );
  } finally {
    server.close();
  }
});

test("notes without a token name commits and git names, and fail on a shallow clone", () => {
  const dir = repo({ ".changeset/20260101000000-a.md": changeset("patch", "Fix.") });
  git(dir, "remote", "add", "origin", "https://github.com/o/r.git");
  const out = path.join(dir, "notes.md");
  const r = spawnSync(process.execPath, [bin, "notes", "--out", out], {
    cwd: dir,
    encoding: "utf8",
    env: ENV,
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /no GITHUB_TOKEN or GH_TOKEN/);
  assert.match(
    fs.readFileSync(out, "utf8"),
    /^### 🐛 Bug fixes\n\n- Fix\. \(\[`[0-9a-f]{7}`\]\(https:\/\/github\.com\/o\/r\/commit\/[0-9a-f]{40}\)\) by t\n$/,
  );

  const shallow = fs.mkdtempSync(path.join(os.tmpdir(), "qk-changeset-shallow-"));
  execFileSync("git", ["clone", "-q", "--depth", "1", `file://${dir}`, shallow], {
    stdio: "ignore",
  });
  const s = run(shallow, "notes", "--out", path.join(shallow, "notes.md"));
  assert.equal(s.code, 1);
  assert.match(s.err, /shallow clone/);
});

test("plan writes notes and the consumed list; consume deletes exactly those", () => {
  const dir = repo(
    {
      ".changeset/20260102000000-b.md": changeset("patch", "Fix a crash."),
      ".changeset/20260101000000-a.md": changeset("minor", "Add GOG.", "feat"),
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
    env: { ...ENV, GITHUB_OUTPUT: ghOutput },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    fs.readFileSync(ghOutput, "utf8"),
    "has_release=true\ncurrent=0.1.0\nversion=0.2.0\n",
  );
  assert.equal(
    fs.readFileSync(path.join(out, "notes.md"), "utf8").replace(/`[0-9a-f]{7}`/g, "SHA"),
    "### ✨ New features\n\n- Add GOG. (SHA) by t\n\n### 🐛 Bug fixes\n\n- Fix a crash. (SHA) by t\n",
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
      env: { ...ENV, GITHUB_OUTPUT: ghOutput },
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
