// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
/** @import { AttributeDefinition, Bump, Changeset, ChangeType, CommitInfo, NoteEntry } from "../src/lib.mjs" */
import {
  bumpVersion,
  compareSemver,
  currentVersionFromTags,
  highestBump,
  nextVersion,
  localCargoPackages,
  parseChangeset,
  parseSemver,
  releaseRoadmap,
  renderNotes,
  setCargoLockVersions,
  setJsonVersion,
  setTomlVersion,
  changesetFileName,
  isChangesetFileName,
  firstNote,
  parseConfig,
  applyVersion,
  changesetBody,
  changesetHeader,
  combineExtensions,
  commitsChangingText,
  commitsQuery,
  noteEntries,
  githubRepoFromRemote,
  parseCommitsResponse,
  parseGitLog,
  provenanceOf,
} from "../src/lib.mjs";

test("changesetFileName puts the UTC time before a short slug", () => {
  const date = new Date(Date.UTC(2026, 10, 28, 9, 5, 7));
  assert.equal(
    changesetFileName(date, 'Random game: the dice in the library toolbar (or "Pick")'),
    "20261128090507-random-game-the-dice-in-the.md",
  );
  assert.equal(
    changesetFileName(date, "Größere Überschrift"),
    "20261128090507-grossere-uberschrift.md",
  );
  assert.equal(changesetFileName(date, "…"), "20261128090507-change.md");
  assert.equal(changesetFileName(date, "x".repeat(80)).length, "20261128090507-".length + 50 + 3);
});

test("isChangesetFileName accepts only timestamped names", () => {
  assert.ok(isChangesetFileName("20261128090507-random-game.md"));
  for (const bad of [
    "e8c260ac.md",
    "2026112809-x.md",
    "20261128090507-.md",
    "20261128090507-A.md",
  ]) {
    assert.ok(!isChangesetFileName(bad), bad);
  }
});

test("parseSemver is strict", () => {
  assert.deepEqual(parseSemver("1.22.3"), { major: 1, minor: 22, patch: 3 });
  for (const bad of ["1.2", "v1.2.3", "1.2.3-rc.1", "a.b.c", ""])
    assert.equal(parseSemver(bad), null);
});

/** @param {string} text */
const v = (text) => parseSemver(text) ?? assert.fail(text);

test("compareSemver orders numerically, not lexically", () => {
  assert.ok(compareSemver(v("0.10.0"), v("0.9.9")) > 0);
  assert.ok(compareSemver(v("1.0.0"), v("0.99.99")) > 0);
  assert.equal(compareSemver(v("1.2.3"), v("1.2.3")), 0);
});

test("bumpVersion resets lower parts, also below 1.0", () => {
  assert.equal(bumpVersion("0.4.7", "patch"), "0.4.8");
  assert.equal(bumpVersion("0.4.7", "minor"), "0.5.0");
  assert.equal(bumpVersion("0.4.7", "major"), "1.0.0");
  assert.equal(bumpVersion("1.2.3", "major"), "2.0.0");
  assert.throws(() => bumpVersion("1.2.3", /** @type {Bump} */ ("huge")));
  assert.throws(() => bumpVersion("nope", "patch"));
});

test("currentVersionFromTags picks the highest v-tag and ignores the rest", () => {
  assert.equal(currentVersionFromTags([]), "0.0.0");
  assert.equal(currentVersionFromTags(["latest", "v1.2", "v1.0.0-rc.1", "x1.0.0"]), "0.0.0");
  assert.equal(currentVersionFromTags(["v0.2.0", "v0.10.0", "v0.9.5", "foo"]), "0.10.0");
  assert.equal(currentVersionFromTags(["v1.0.0\n", "v0.99.0"]), "1.0.0");
});

/**
 * A list attribute like a project might define: `[a, b]` with allowed values.
 * @type {AttributeDefinition}
 */
const tags = {
  parse: (value) => {
    const items = value
      .replace(/^\[(.*)\]$/, "$1")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const bad = items.find((item) => !["x", "y"].includes(item));
    if (bad !== undefined || items.length === 0) throw new Error(`expected x or y (got '${bad}')`);
    return items;
  },
  format: (value) => `[${/** @type {string[]} */ (value).join(", ")}]`,
};

/** @type {Changeset} */
const fixChangeset = { bump: "patch", type: "fix", attributes: {}, body: "Fix." };

test("parseChangeset reads bump, type, extension attributes and body", () => {
  const c = parseChangeset(
    "---\nbump: minor   # major | minor | patch\ntype: feat\n---\nAdd Epic.\n\nMore.\n",
  );
  assert.deepEqual(c, { bump: "minor", type: "feat", attributes: {}, body: "Add Epic.\n\nMore." });
  assert.equal(parseChangeset("---\r\nbump: patch\r\ntype: fix\r\n---\r\nFix.\r\n").body, "Fix.");
  const p = parseChangeset("---\nbump: patch\ntype: fix\ntags: [y, x]\n---\nx\n", "a.md", { tags });
  assert.deepEqual(p.attributes, { tags: ["y", "x"] });
});

test("parseChangeset rejects malformed files", () => {
  assert.throws(() => parseChangeset("bump: minor\nText"), /header/);
  assert.throws(() => parseChangeset("---\nbump: minor\nText"), /not closed/);
  assert.throws(() => parseChangeset("---\nbump: huge\ntype: fix\n---\nText"), /bump/);
  assert.throws(() => parseChangeset("---\n---\nText"), /bump/);
  assert.throws(() => parseChangeset("---\nbump: patch\n---\nText"), /'type' must be one of/);
  assert.throws(() => parseChangeset("---\nbump: patch\ntype: chore\n---\nText"), /'type'/);
  assert.throws(() => parseChangeset("---\nbump: patch\ntype: fix\n---\n  \n"), /empty/);
  const head = "---\nbump: patch\ntype: fix\n";
  assert.throws(() => parseChangeset(`${head}tags: x\n---\nx`), /unknown header key 'tags'/);
  assert.throws(
    () => parseChangeset(`${head}tags: [z]\n---\nx`, "a.md", { tags }),
    /^Error: a\.md: 'tags': expected x or y \(got 'z'\)$/,
  );
});

test("changesetHeader writes attribute texts after bump and type", () => {
  assert.equal(changesetHeader("minor", "feat"), "---\nbump: minor\ntype: feat\n---\n");
  const text = `${changesetHeader("patch", "security", { tags: "[x, y]" })}Body.\n`;
  assert.equal(text, "---\nbump: patch\ntype: security\ntags: [x, y]\n---\nBody.\n");
  assert.deepEqual(parseChangeset(text, "c", { tags }).attributes, { tags: ["x", "y"] });
});

test("combineExtensions merges attributes, parts and hooks in order", () => {
  const ext = combineExtensions([
    {
      name: "a.mjs",
      extension: {
        attributes: { tags },
        parts: [{ id: "dev", heading: "For developers" }],
        part: (/** @type {Changeset} */ c) => (c.attributes.tags ? "dev" : undefined),
        bullet: (/** @type {string} */ t) => `A ${t}`,
      },
    },
    {
      name: "b.mjs",
      extension: { part: () => "ignored", bullet: (/** @type {string} */ t) => `B ${t}` },
    },
  ]);
  assert.deepEqual(Object.keys(ext.attributes), ["tags"]);
  assert.deepEqual(ext.parts, [{ id: "dev", heading: "For developers" }]);
  const tagged = { ...fixChangeset, attributes: { tags: ["x"] } };
  assert.equal(ext.part(tagged), "dev");
  assert.equal(ext.part(fixChangeset), "ignored");
  assert.equal(ext.bullet("Fix.", tagged), "B A Fix.");
});

/** @param {unknown} extension */
const one = (extension) => () => combineExtensions([{ name: "e.mjs", extension }]);

test("combineExtensions refuses malformed or clashing extensions", () => {
  assert.throws(one(null), /e\.mjs: the default export must be an object/);
  assert.throws(one({ hooks: {} }), /unknown key 'hooks'/);
  assert.throws(one({ attributes: { type: tags } }), /'type' is already defined/);
  assert.throws(one({ attributes: { "a b": tags } }), /not a valid header key/);
  assert.throws(one({ attributes: { tags: {} } }), /needs a parse\(value\) function/);
  assert.throws(one({ parts: [{ id: "p" }] }), /part 'p' needs a 'heading'/);
  assert.throws(one({ bullet: "x" }), /'bullet' must be a function/);
  assert.throws(
    () =>
      combineExtensions([
        { name: "a.mjs", extension: { attributes: { tags } } },
        { name: "b.mjs", extension: { attributes: { tags } } },
      ]),
    /b\.mjs: the attribute 'tags' is already defined/,
  );
});

test("noteEntries applies the extensions and refuses an undeclared part", () => {
  const changeset = { ...fixChangeset, file: "a.md" };
  assert.deepEqual(noteEntries([changeset]), [{ type: "fix", body: "Fix." }]);
  const ext = combineExtensions([
    {
      name: "e",
      extension: {
        parts: [{ id: "p", heading: "P" }],
        part: () => "p",
        bullet: (/** @type {string} */ t) => `[T] ${t}`,
      },
    },
  ]);
  assert.deepEqual(noteEntries([changeset], ext), [{ type: "fix", part: "p", body: "[T] Fix." }]);
  const wrong = combineExtensions([{ name: "e", extension: { part: () => "nope" } }]);
  assert.throws(() => noteEntries([changeset], wrong), /a\.md: .*unknown part 'nope'/);
});

/** @param {Bump[]} bumps */
const cs = (...bumps) => bumps.map((bump) => ({ bump }));

test("highestBump and nextVersion", () => {
  assert.equal(highestBump([]), null);
  assert.equal(highestBump(cs("patch", "minor", "patch")), "minor");
  assert.equal(highestBump(cs("patch", "major", "minor")), "major");
  assert.equal(nextVersion("0.0.0", []), null);
  assert.equal(nextVersion("0.3.1", cs("patch", "minor")), "0.4.0");
  assert.equal(nextVersion("0.3.1", cs("major")), "1.0.0");
  assert.equal(nextVersion("0.0.0", cs("patch")), "0.0.1");
});

/**
 * @param {ChangeType} type
 * @param {string} body
 * @param {string} [part]
 * @returns {NoteEntry}
 */
const entry = (type, body, part) => (part ? { type, body, part } : { type, body });

test("renderNotes groups by type, the main part first, then each further part", () => {
  const notes = renderNotes(
    [
      entry("fix", "Fix a crash."),
      entry("feat", "[Store] New store API.", "plugins"),
      entry("breaking", "New library format.\nRe-scan after updating."),
      entry("feat", "Add GOG."),
      entry("security", "[Store, Theme] Themes load only their own files.", "plugins"),
      entry("feat", "Add Xbox."),
    ],
    [
      { id: "empty", heading: "Nobody" },
      { id: "plugins", heading: "🧩 For plugin authors" },
    ],
  );
  assert.equal(
    notes,
    [
      "### ⚠️ Breaking changes",
      "",
      "- New library format.",
      "  Re-scan after updating.",
      "",
      "### ✨ New features",
      "",
      "- Add GOG.",
      "- Add Xbox.",
      "",
      "### 🐛 Bug fixes",
      "",
      "- Fix a crash.",
      "",
      "### 🧩 For plugin authors",
      "",
      "#### 🔒 Security",
      "",
      "- [Store, Theme] Themes load only their own files.",
      "",
      "#### ✨ New features",
      "",
      "- [Store] New store API.",
      "",
    ].join("\n"),
  );
});

test("renderNotes ends each bullet with its pull requests, commits and authors", () => {
  /** @type {NoteEntry} */
  const withRefs = {
    ...entry("fix", "Fix a crash.\nSecond line."),
    provenance: {
      refs: [
        { kind: "pr", id: "12", url: "https://github.com/o/r/pull/12" },
        { kind: "commit", id: "abc1234", url: "https://github.com/o/r/commit/abc1234ff" },
        { kind: "commit", id: "def5678" },
      ],
      authors: ["@octo", "Jane Doe"],
    },
  };
  assert.equal(
    renderNotes([withRefs]),
    "### 🐛 Bug fixes\n\n- Fix a crash.\n  Second line. ([#12](https://github.com/o/r/pull/12), [`abc1234`](https://github.com/o/r/commit/abc1234ff), `def5678`) by @octo, Jane Doe\n",
  );
});

const sha = (/** @type {string} */ c) => c.repeat(40);

test("parseGitLog reads commits oldest first, with the file's path in each", () => {
  const log = `\x1e${sha("b")}\x1fBea\n\nR100\t.changeset/old.md\t.changeset/new.md\n\x1e${sha("a")}\x1fAl Smith\n\nA\t.changeset/old.md\n`;
  assert.deepEqual(parseGitLog(log), [
    { sha: sha("a"), name: "Al Smith", path: ".changeset/old.md" },
    { sha: sha("b"), name: "Bea", path: ".changeset/new.md" },
  ]);
  assert.deepEqual(parseGitLog(`\x1e${sha("c")}\x1fCy\n`), [
    { sha: sha("c"), name: "Cy", path: "" },
  ]);
  assert.deepEqual(parseGitLog(""), []);
});

test("changesetBody is the text after the header", () => {
  assert.equal(changesetBody("---\r\nbump: patch\r\n---\r\n\r\nFix.\r\nMore.\r\n"), "Fix.\nMore.");
  assert.equal(changesetBody("No header."), "No header.");
});

test("commitsChangingText keeps the first commit and those that changed the text", () => {
  const commits = ["a", "b", "c", "d", "e"].map((c) => ({ sha: sha(c) }));
  const texts = [
    "---\nbump: patch\n---\nFix.",
    "---\nbump: patch\ntype: fix\n---\nFix.\n", // header only
    "---\nbump: patch\ntype: fix\n---\nFix it.",
    null, // unreadable: counts
    "---\nbump: minor\ntype: fix\n---\nFix it.", // header only, after an unreadable one: counts
  ];
  assert.deepEqual(
    commitsChangingText(commits, texts).map((c) => c.sha[0]),
    ["a", "c", "d", "e"],
  );
});

test("githubRepoFromRemote reads https and ssh remotes of github.com only", () => {
  assert.equal(
    githubRepoFromRemote("https://github.com/questkeep/questkeep.git\n"),
    "questkeep/questkeep",
  );
  assert.equal(
    githubRepoFromRemote("git@github.com:questkeep/changeset.git"),
    "questkeep/changeset",
  );
  assert.equal(githubRepoFromRemote("ssh://git@github.com/o/r"), "o/r");
  assert.equal(githubRepoFromRemote("https://gitlab.com/o/r.git"), null);
  assert.equal(githubRepoFromRemote("https://github.com/o/r/extra"), null);
});

test("commitsQuery refuses anything but commit hashes", () => {
  assert.match(commitsQuery([sha("a")]), /c0: object\(oid: "a{40}"\)/);
  assert.throws(() => commitsQuery(['a") { x } #']), /not a commit hash/);
});

test("parseCommitsResponse takes the login and the first merged pull request", () => {
  const info = parseCommitsResponse(
    {
      data: {
        repository: {
          c0: {
            author: { user: { login: "octo" } },
            associatedPullRequests: {
              nodes: [
                { number: 9, url: "u9", merged: false },
                { number: 14, url: "u14", merged: true },
                { number: 12, url: "u12", merged: true },
              ],
            },
          },
          c1: { author: { user: null }, associatedPullRequests: { nodes: [] } },
          c2: null,
        },
      },
    },
    [sha("a"), sha("b"), sha("c")],
  );
  assert.deepEqual(info.get(sha("a")), { login: "octo", pr: { number: 12, url: "u12" } });
  assert.deepEqual(info.get(sha("b")), { login: null, pr: null });
  assert.equal(info.has(sha("c")), false);
  assert.throws(
    () => parseCommitsResponse({ errors: [{ message: "Bad credentials" }] }, []),
    /Bad credentials/,
  );
  assert.throws(() => parseCommitsResponse({ data: {} }, []), /no repository/);
});

test("provenanceOf lists each pull request and author once, other commits by hash", () => {
  const commits = [
    { sha: sha("a"), name: "Octo Cat" },
    { sha: sha("b"), name: "Octo Cat" },
    { sha: sha("c"), name: "Jane_Doe" },
    { sha: sha("d"), name: "Octo Cat" },
  ];
  /** @type {Map<string, CommitInfo>} */
  const info = new Map([
    [sha("a"), { login: "octo", pr: { number: 5, url: "u5" } }],
    [sha("b"), { login: "octo", pr: { number: 5, url: "u5" } }],
    [sha("d"), { login: "octo", pr: null }],
  ]);
  assert.deepEqual(provenanceOf(commits, info, "https://github.com/o/r/commit/"), {
    refs: [
      { kind: "pr", id: "5", url: "u5" },
      { kind: "commit", id: "ccccccc", url: `https://github.com/o/r/commit/${sha("c")}` },
      { kind: "commit", id: "ddddddd", url: `https://github.com/o/r/commit/${sha("d")}` },
    ],
    authors: ["@octo", "Jane\\_Doe"],
  });
  assert.deepEqual(provenanceOf(commits.slice(2, 3), new Map(), null), {
    refs: [{ kind: "commit", id: "ccccccc" }],
    authors: ["Jane\\_Doe"],
  });
});

test("setTomlVersion edits only the named section", () => {
  const toml =
    '[workspace.package]\nversion = "0.1.0"\nedition = "2024"\n\n[dependencies]\nversion = "9"\n';
  const out = setTomlVersion(toml, "workspace.package", "0.2.0");
  assert.equal(out, toml.replace('"0.1.0"', '"0.2.0"'));
  const inherited = '[package]\nname = "a"\nversion.workspace = true\n';
  assert.equal(setTomlVersion(inherited, "package", "1.0.0"), inherited);
  assert.equal(setTomlVersion(inherited, "missing", "1.0.0"), inherited);
  assert.equal(
    setTomlVersion('[package]\r\nname = "a"\r\nversion = "0.1.0"\r\n', "package", "0.3.0"),
    '[package]\r\nname = "a"\r\nversion = "0.3.0"\r\n',
  );
});

test("setJsonVersion keeps formatting and skips nested versions", () => {
  const json =
    '{\n  "name": "x",\n  "version": "0.1.0",\n  "nested": {\n    "version": "5"\n  }\n}\n';
  assert.equal(setJsonVersion(json, "1.2.3"), json.replace('"0.1.0"', '"1.2.3"'));
  assert.throws(() => setJsonVersion("{}", "1.0.0"));
});

test("setCargoLockVersions touches only the listed packages", () => {
  const lock = [
    '[[package]]\nname = "questkeep"\nversion = "0.1.0"\ndependencies = [\n "serde",\n]\n',
    '[[package]]\nname = "questkeep-core"\nversion = "0.1.0"\n',
    '[[package]]\nname = "serde"\nversion = "0.1.0"\n',
  ].join("\n");
  const out = setCargoLockVersions(lock, ["questkeep", "questkeep-core"], "0.2.0");
  assert.match(out, /name = "questkeep"\nversion = "0.2.0"/);
  assert.match(out, /name = "questkeep-core"\nversion = "0.2.0"/);
  assert.match(out, /name = "serde"\nversion = "0.1.0"/);
});

test("localCargoPackages lists the packages built from this repository", () => {
  const lock = [
    "version = 4\n",
    '[[package]]\nname = "questkeep-store-steam"\nversion = "0.1.0"\ndependencies = [\n "serde",\n]\n',
    '[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n',
    '[[package]]\nname = "questkeep"\nversion = "0.1.0"\n',
  ].join("\n");
  assert.deepEqual(localCargoPackages(lock), ["questkeep-store-steam", "questkeep"]);
});

test("releaseRoadmap names the next-release heading after the version", () => {
  const text =
    "# Roadmap\n\n## Done in v0.5\n\nOld.\n\n## Done in the next release\n\nNew.\n\n## Next\n";
  assert.equal(
    releaseRoadmap(text, "0.6.0"),
    "# Roadmap\n\n## Done in v0.5\n\nOld.\n\n## Done in v0.6\n\nNew.\n\n## Next\n",
  );
  assert.match(releaseRoadmap(text, "0.6.1"), /^## Done in v0\.6\.1$/m);
  assert.match(
    releaseRoadmap(text.replace("release\n", "release\r\n"), "1.0.0"),
    /^## Done in v1\.0\r$/m,
  );
  assert.equal(releaseRoadmap("# Roadmap\n\n## Next\n", "0.6.0"), "# Roadmap\n\n## Next\n");
  assert.throws(() => releaseRoadmap(text, "v0.6.0"));
});

test("releaseRoadmap takes another heading and keeps its level", () => {
  const text = "# Changelog\n\n### Unreleased\n\nNew.\n";
  assert.equal(
    releaseRoadmap(text, "2.1.0", "### Unreleased"),
    "# Changelog\n\n### Done in v2.1\n\nNew.\n",
  );
  assert.equal(releaseRoadmap("## Done (next)\n", "1.0.0", "## Done (next)"), "## Done in v1.0\n");
});

test("firstNote is the first bullet of the notes", () => {
  assert.equal(firstNote("### Minor changes\n\n- First release.\n- More.\n"), "First release.");
  assert.equal(firstNote("Plain text\n"), "Plain text");
  assert.equal(firstNote("### Only a heading\n"), "");
});

test("parseConfig reads versionFiles with their options", () => {
  const config = parseConfig(
    JSON.stringify({
      versionFiles: [
        { path: "plugin.json", type: "json" },
        { path: "Cargo.toml", type: "toml", section: "workspace.package", optional: true },
        { path: "Cargo.lock", type: "cargo-lock", optional: true },
        { path: "docs/ROADMAP.md", type: "roadmap" },
      ],
    }),
  );
  assert.deepEqual(config.versionFiles, [
    { path: "plugin.json", type: "json", optional: false },
    { path: "Cargo.toml", type: "toml", optional: true, section: "workspace.package" },
    { path: "Cargo.lock", type: "cargo-lock", optional: true },
    { path: "docs/ROADMAP.md", type: "roadmap", optional: false },
  ]);
  assert.deepEqual(parseConfig("{}").versionFiles, []);
  assert.deepEqual(parseConfig('\uFEFF{"versionFiles": []}').versionFiles, []);
});

/** @param {unknown} versionFiles */
const badConfig = (versionFiles) => () => parseConfig(JSON.stringify({ versionFiles }));

test("parseConfig rejects bad entries with their index", () => {
  assert.throws(() => parseConfig("{"), /not valid JSON/);
  assert.throws(() => parseConfig("[]"), /JSON object/);
  assert.throws(badConfig("x"), /must be an array/);
  assert.throws(badConfig([{ path: "a.json", type: "yaml" }]), /versionFiles\[0\]: 'type'/);
  assert.throws(
    badConfig([{ path: "a.json", type: "json" }, { type: "json" }]),
    /versionFiles\[1\]: 'path'/,
  );
  for (const path of ["/etc/x.json", "../x.json", "a/../../x.json", "a\\..\\x.json"]) {
    assert.throws(badConfig([{ path, type: "json" }]), /inside the repository/, path);
  }
  assert.throws(
    badConfig([{ path: "a.json", type: "json", section: "x" }]),
    /unknown key 'section'/,
  );
  assert.throws(
    badConfig([{ path: "a.toml", type: "toml", section: 3 }]),
    /'section' must be a string/,
  );
  assert.throws(badConfig([{ path: "a.json", type: "json", optional: "yes" }]), /'optional'/);
});

test("applyVersion edits each kind of file", () => {
  assert.equal(
    applyVersion({ type: "json" }, '{\n  "version": "0.1.0"\n}\n', "1.0.0"),
    '{\n  "version": "1.0.0"\n}\n',
  );
  assert.equal(
    applyVersion({ type: "toml" }, '[package]\nversion = "0.1.0"\n', "1.0.0"),
    '[package]\nversion = "1.0.0"\n',
  );
  assert.equal(
    applyVersion(
      { type: "toml", section: "workspace.package" },
      '[workspace.package]\nversion = "0.1.0"\n',
      "1.0.0",
    ),
    '[workspace.package]\nversion = "1.0.0"\n',
  );
  assert.equal(
    applyVersion({ type: "cargo-lock" }, '[[package]]\nname = "me"\nversion = "0.1.0"\n', "1.0.0"),
    '[[package]]\nname = "me"\nversion = "1.0.0"\n',
  );
  assert.equal(
    applyVersion({ type: "roadmap" }, "## Done in the next release\n", "1.2.0"),
    "## Done in v1.2\n",
  );
  assert.throws(() => applyVersion({ type: "json" }, "{}", "v1.0.0"), /valid X.Y.Z/);
});
