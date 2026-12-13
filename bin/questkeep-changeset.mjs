#!/usr/bin/env node
// @ts-check
// Changeset CLI. Dependency-free (`node:` built-ins only).
//
//   questkeep-changeset add <major|minor|patch> <type> "<summary>" [--<attribute> <value>] [--slug <words>]
//   questkeep-changeset status
//   questkeep-changeset check
//   questkeep-changeset dev-version
//   questkeep-changeset plan --out-dir <dir> [--github-output]
//   questkeep-changeset version --write <X.Y.Z>
//   questkeep-changeset notes --out <file>
//   questkeep-changeset consume [--list <file>]
//
// It works on the project whose `.changeset/` folder is nearest above the current directory (else
// the git repository's top folder). The current version is the highest `vX.Y.Z` git tag (0.0.0
// without tags). `version --write` edits the files listed in `.changeset/config.json`. See README.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { changesetProvenance } from "../src/history.mjs";
import {
  BUMPS,
  CHANGE_TYPES,
  isBump,
  isChangeType,
  applyVersion,
  changesetFileName,
  changesetHeader,
  combineExtensions,
  currentVersionFromTags,
  formatAttribute,
  isChangesetFileName,
  nextVersion,
  parseChangeset,
  noteEntries,
  parseConfig,
  parseSemver,
  renderNotes,
} from "../src/lib.mjs";

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

/** @param {unknown} e */
function messageOf(e) {
  return e instanceof Error ? e.message : String(e);
}

/** The project: the nearest folder above the current one with `.changeset/`, else the git top. */
function findRoot() {
  for (let dir = process.cwd(); ;) {
    if (fs.existsSync(path.join(dir, ".changeset"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (top) return top;
  } catch {
    // Not in a git repository: the current folder.
  }
  return process.cwd();
}

const root = findRoot();
const changesetDir = path.join(root, ".changeset");

/**
 * Value following `--name`, or `undefined`.
 * @param {readonly string[]} args
 * @param {string} name
 * @returns {string | undefined}
 */
function option(args, name) {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) fail(`--${name} needs a value`);
  return value;
}

function currentVersion() {
  let out;
  try {
    out = execFileSync("git", ["tag", "--list", "v*"], { cwd: root, encoding: "utf8" });
  } catch {
    fail(`cannot read the git tags in ${root}; is it a git repository?`);
  }
  return currentVersionFromTags(out.split(/\r?\n/).filter(Boolean));
}

/** The config, or `null` without `.changeset/config.json`. Fails on a bad one. */
function readConfigIfAny() {
  return fs.existsSync(path.join(changesetDir, "config.json")) ? readConfig() : null;
}

/**
 * The project's extensions: the modules listed in `extensions` of the config, combined. Fails on a
 * module that can't be loaded or is malformed.
 */
async function loadExtensions() {
  const files = readConfigIfAny()?.extensions ?? [];
  /** @type {{ name: string, extension: unknown }[]} */
  const modules = [];
  for (const file of files) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) fail(`.changeset/config.json: the extension ${file} does not exist`);
    try {
      // Sequential on purpose: the modules are combined in the config's order.
      // oxlint-disable-next-line no-await-in-loop
      const loaded = await import(pathToFileURL(full).href);
      modules.push({ name: file, extension: loaded.default });
    } catch (e) {
      fail(`cannot load the extension ${file}: ${messageOf(e)}`);
    }
  }
  try {
    return combineExtensions(modules);
  } catch (e) {
    fail(messageOf(e));
  }
}

/**
 * Pending changesets as `{ file, bump, type, attributes, body }`, sorted by file name: the `yyyyMMddHHmmss-` prefix
 * puts them in release-note order. Fails on malformed files.
 */
function pendingChangesets() {
  if (!fs.existsSync(changesetDir)) return [];
  try {
    return fs
      .readdirSync(changesetDir)
      .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
      .toSorted()
      .map((file) => {
        const text = fs.readFileSync(path.join(changesetDir, file), "utf8");
        return Object.assign(parseChangeset(text, `.changeset/${file}`, extensions.attributes), {
          file,
        });
      });
  } catch (e) {
    fail(messageOf(e));
  }
}

function readConfig() {
  const file = path.join(changesetDir, "config.json");
  if (!fs.existsSync(file)) {
    fail(
      ".changeset/config.json is missing: list the files that carry the version in 'versionFiles' (see the README of @questkeep/changeset)",
    );
  }
  try {
    return parseConfig(fs.readFileSync(file, "utf8"));
  } catch (e) {
    fail(messageOf(e));
  }
}

/** @param {string} version */
function writeVersion(version) {
  if (!parseSemver(version)) fail(`'${version}' is not a valid X.Y.Z version`);
  const { versionFiles } = readConfig();
  if (versionFiles.length === 0) fail(".changeset/config.json lists no versionFiles");
  for (const file of versionFiles) {
    const full = path.join(root, file.path);
    if (!fs.existsSync(full)) {
      if (file.optional) {
        console.log(`missing    ${file.path} (optional)`);
        continue;
      }
      fail(`${file.path} does not exist (mark it "optional": true if that is expected)`);
    }
    const before = fs.readFileSync(full, "utf8");
    let after;
    try {
      after = applyVersion(file, before, version);
    } catch (e) {
      fail(`${file.path}: ${messageOf(e)}`);
    }
    if (after !== before) fs.writeFileSync(full, after);
    console.log(`${after === before ? "unchanged" : "updated"}  ${file.path}`);
  }
}

function printStatus() {
  const current = currentVersion();
  const changesets = pendingChangesets();
  const next = nextVersion(current, changesets);
  console.log(`Current version (latest v* tag): ${current}`);
  console.log(`Pending changesets: ${changesets.length}`);
  for (const c of changesets) {
    const tags = [
      c.bump,
      c.type,
      ...Object.entries(c.attributes).map(([key, value]) => {
        const definition = extensions.attributes[key];
        return `${key}=${definition ? formatAttribute(definition, value) : String(value)}`;
      }),
    ].join(" ");
    console.log(`  [${tags}] ${c.file}: ${c.body.split("\n")[0]}`);
  }
  console.log(next ? `Next version: ${next}` : "Next version: none (nothing to release)");
  const unnamed = changesets.filter((c) => !isChangesetFileName(c.file));
  if (unnamed.length > 0) {
    console.log(
      `Warning: not named yyyyMMddHHmmss-<summary>.md (UTC), so out of order: ${unnamed.map((c) => c.file).join(", ")}`,
    );
  }
}

/** @param {Record<string, string>} values */
function appendGithubOutput(values) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) fail("GITHUB_OUTPUT is not set");
  fs.appendFileSync(
    file,
    Object.entries(values)
      .map(([k, v]) => `${k}=${v}\n`)
      .join(""),
  );
}

/**
 * The release notes of the changesets, with the pull requests, commits and authors of each.
 * @param {ReturnType<typeof pendingChangesets>} changesets
 */
async function releaseNotes(changesets) {
  try {
    const provenance = await changesetProvenance(
      changesetDir,
      changesets.map((c) => c.file),
    );
    const withProvenance = changesets.map((c) =>
      Object.assign({}, c, { provenance: provenance.get(c.file) }),
    );
    return renderNotes(noteEntries(withProvenance, extensions), extensions.parts);
  } catch (e) {
    fail(`cannot write the release notes: ${messageOf(e)}`);
  }
}

function addUsage() {
  const attributes = Object.entries(extensions.attributes).map(
    ([key, definition]) => ` [--${key} ${definition.description ?? "<value>"}]`,
  );
  return `usage: add <${BUMPS.join("|")}> <${Object.keys(CHANGE_TYPES).join("|")}> "<summary>"${attributes.join("")} [--slug <words>]`;
}

const USAGE =
  "usage: questkeep-changeset <add|status|check|dev-version|plan|version|notes|consume> ...";
const [command, ...args] = process.argv.slice(2);
const extensions = await loadExtensions();

switch (command) {
  case "add": {
    const slug = option(args, "slug");
    const withValue = new Set([
      "--slug",
      ...Object.keys(extensions.attributes).map((k) => `--${k}`),
    ]);
    for (const arg of args) {
      if (arg.startsWith("--") && !withValue.has(arg)) fail(`unknown option ${arg}; ${addUsage()}`);
    }
    const [bump, type, ...summary] = args.filter(
      (a, i) => !withValue.has(a) && !withValue.has(args[i - 1] ?? ""),
    );
    if (!isBump(bump) || !isChangeType(type)) fail(addUsage());
    const body = summary.join(" ").trim();
    if (!body) fail("the summary must not be empty");
    /** @type {Record<string, string>} */
    const attributes = {};
    for (const [key, definition] of Object.entries(extensions.attributes)) {
      const value = option(args, key);
      if (value === undefined) continue;
      try {
        attributes[key] = formatAttribute(definition, definition.parse(value));
      } catch (e) {
        fail(`--${key}: ${messageOf(e)}`);
      }
    }
    fs.mkdirSync(changesetDir, { recursive: true });
    const file = changesetFileName(new Date(), slug ?? body);
    try {
      fs.writeFileSync(
        path.join(changesetDir, file),
        `${changesetHeader(bump, type, attributes)}${body}\n`,
        {
          flag: "wx",
        },
      );
    } catch {
      fail(`.changeset/${file} already exists; pass another --slug`);
    }
    console.log(`Created .changeset/${file}`);
    break;
  }
  case "check": {
    // For quality gates and CI: every pending changeset parses and has an ordering name, and the
    // config (if any) is valid.
    const bad = pendingChangesets()
      .map((c) => c.file)
      .filter((f) => !isChangesetFileName(f));
    if (bad.length > 0) {
      fail(
        `changeset names must be yyyyMMddHHmmss-<slug>.md (UTC; 'changeset add' creates them): ${bad.join(", ")}`,
      );
    }
    console.log("Changesets ok.");
    break;
  }
  case "status":
    printStatus();
    break;
  case "dev-version": {
    // For dev launchers: the version the pending changesets will release, else the current one.
    const current = currentVersion();
    console.log(nextVersion(current, pendingChangesets()) ?? current);
    break;
  }
  case "plan": {
    // Used by release workflows: decides whether there is a release and records what it contains.
    const outDir = option(args, "out-dir") ?? fail("plan needs --out-dir <dir>");
    const current = currentVersion();
    const changesets = pendingChangesets();
    const next = nextVersion(current, changesets);
    fs.mkdirSync(outDir, { recursive: true });
    if (next) {
      fs.writeFileSync(path.join(outDir, "notes.md"), await releaseNotes(changesets));
      fs.writeFileSync(
        path.join(outDir, "consumed.txt"),
        `${changesets.map((c) => c.file).join("\n")}\n`,
      );
    }
    printStatus();
    if (args.includes("--github-output")) {
      appendGithubOutput({ has_release: next ? "true" : "false", current, version: next ?? "" });
    }
    break;
  }
  case "version": {
    const version = option(args, "write") ?? fail("usage: version --write <X.Y.Z>");
    writeVersion(version);
    break;
  }
  case "notes": {
    const out = option(args, "out") ?? fail("usage: notes --out <file>");
    const changesets = pendingChangesets();
    if (changesets.length === 0) fail("no pending changesets");
    fs.writeFileSync(out, await releaseNotes(changesets));
    console.log(`Wrote release notes for ${changesets.length} changeset(s) to ${out}`);
    break;
  }
  case "consume": {
    // Deletes the changeset files of a release: those named in --list, or all pending ones.
    const list = option(args, "list");
    const names = list
      ? fs.readFileSync(list, "utf8").split(/\r?\n/).filter(Boolean)
      : pendingChangesets().map((c) => c.file);
    for (const name of names) {
      if (
        name !== path.basename(name) ||
        !name.endsWith(".md") ||
        name.toLowerCase() === "readme.md"
      ) {
        fail(`refusing to delete '${name}'`);
      }
      fs.rmSync(path.join(changesetDir, name), { force: true });
      console.log(`deleted .changeset/${name}`);
    }
    break;
  }
  case undefined:
  case "help":
  case "--help":
  case "-h":
    console.log(USAGE);
    break;
  default:
    fail(USAGE);
}
