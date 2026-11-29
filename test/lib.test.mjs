// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
/** @import { Bump } from "../src/lib.mjs" */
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

test("parseChangeset reads bump and body", () => {
  const c = parseChangeset("---\nbump: minor   # major | minor | patch\n---\nAdd Epic.\n\nMore.\n");
  assert.deepEqual(c, { bump: "minor", body: "Add Epic.\n\nMore." });
  assert.equal(parseChangeset("---\r\nbump: patch\r\n---\r\nFix.\r\n").body, "Fix.");
});

test("parseChangeset rejects malformed files", () => {
  assert.throws(() => parseChangeset("bump: minor\nText"), /header/);
  assert.throws(() => parseChangeset("---\nbump: minor\nText"), /not closed/);
  assert.throws(() => parseChangeset("---\nbump: huge\n---\nText"), /bump/);
  assert.throws(() => parseChangeset("---\n---\nText"), /bump/);
  assert.throws(() => parseChangeset("---\nbump: patch\n---\n  \n"), /empty/);
});

/** @param {Bump[]} bumps */
const cs = (...bumps) => bumps.map((bump) => ({ bump, body: "x" }));

test("highestBump and nextVersion", () => {
  assert.equal(highestBump([]), null);
  assert.equal(highestBump(cs("patch", "minor", "patch")), "minor");
  assert.equal(highestBump(cs("patch", "major", "minor")), "major");
  assert.equal(nextVersion("0.0.0", []), null);
  assert.equal(nextVersion("0.3.1", cs("patch", "minor")), "0.4.0");
  assert.equal(nextVersion("0.3.1", cs("major")), "1.0.0");
  assert.equal(nextVersion("0.0.0", cs("patch")), "0.0.1");
});

test("renderNotes groups by bump with multi-line bullets", () => {
  const notes = renderNotes([
    { bump: "patch", body: "Fix a crash." },
    { bump: "major", body: "New library format.\nRe-scan after updating." },
    { bump: "minor", body: "Add GOG." },
    { bump: "minor", body: "Add Xbox." },
  ]);
  assert.equal(
    notes,
    [
      "### Major changes",
      "",
      "- New library format.",
      "  Re-scan after updating.",
      "",
      "### Minor changes",
      "",
      "- Add GOG.",
      "- Add Xbox.",
      "",
      "### Patch changes",
      "",
      "- Fix a crash.",
      "",
    ].join("\n"),
  );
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
