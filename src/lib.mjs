// @ts-check
// Pure helpers of the changeset tool. No I/O here, so everything is unit-tested (see
// test/lib.test.mjs). Projects import these from `@questkeep/changeset` for their own release
// scripts. Only `node:` built-ins are used anywhere in this package.

/** @typedef {"major" | "minor" | "patch"} Bump */
/** @typedef {{ major: number, minor: number, patch: number }} Semver */
/** @typedef {{ bump: Bump, body: string }} Changeset */
/** @typedef {"json" | "toml" | "cargo-lock" | "roadmap"} VersionFileType */
/**
 * One entry of `versionFiles` in `.changeset/config.json`.
 * @typedef {object} VersionFile
 * @property {string} path relative to the project folder
 * @property {VersionFileType} type
 * @property {boolean} optional a missing file is skipped instead of failing
 * @property {string} [section] `toml`: the section with the version (default `package`)
 * @property {string} [heading] `roadmap`: the heading to rename (default {@link ROADMAP_NEXT_HEADING})
 */
/** @typedef {{ versionFiles: VersionFile[] }} Config */

/** @type {readonly Bump[]} */
export const BUMPS = ["major", "minor", "patch"];

/**
 * @param {unknown} value
 * @returns {value is Bump}
 */
export function isBump(value) {
  return BUMPS.includes(/** @type {Bump} */ (value));
}

/**
 * Parses `X.Y.Z` (no prefix, no pre-release).
 * @param {string} text
 * @returns {Semver | null}
 */
export function parseSemver(text) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(text).trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : null;
}

/** @param {Semver} v */
export function formatSemver(v) {
  return `${v.major}.${v.minor}.${v.patch}`;
}

/**
 * Negative, zero or positive like a sort comparator.
 * @param {Semver} a
 * @param {Semver} b
 */
export function compareSemver(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/**
 * @param {string | Semver} version
 * @param {Bump} bump
 * @returns {string}
 */
export function bumpVersion(version, bump) {
  const v = typeof version === "string" ? parseSemver(version) : version;
  if (!v) throw new Error(`Invalid version: ${version}`);
  switch (bump) {
    case "major":
      return formatSemver({ major: v.major + 1, minor: 0, patch: 0 });
    case "minor":
      return formatSemver({ major: v.major, minor: v.minor + 1, patch: 0 });
    case "patch":
      return formatSemver({ major: v.major, minor: v.minor, patch: v.patch + 1 });
    default:
      throw new Error(`Invalid bump '${bump}' (expected ${BUMPS.join(", ")})`);
  }
}

/**
 * The highest semver among tags named `v<int>.<int>.<int>`; `0.0.0` when there is none.
 * @param {readonly string[]} tags
 */
export function currentVersionFromTags(tags) {
  /** @type {Semver | null} */
  let best = null;
  for (const tag of tags) {
    const m = /^v(\d+\.\d+\.\d+)$/.exec(tag.trim());
    const v = m?.[1] ? parseSemver(m[1]) : null;
    if (v && (!best || compareSemver(v, best) > 0)) best = v;
  }
  return best ? formatSemver(best) : "0.0.0";
}

/**
 * Removes a leading byte order mark.
 * @param {string} text
 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parses one changeset file: a `---` delimited header with `bump: major|minor|patch` (a trailing
 * `# comment` is allowed) followed by the release-note text.
 * @param {string} text
 * @param {string} [name] for error messages
 * @returns {Changeset}
 */
export function parseChangeset(text, name = "changeset") {
  const lines = stripBom(text).split(/\r?\n/);
  if (lines[0]?.trim() !== "---") throw new Error(`${name}: must start with a '---' header`);
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) throw new Error(`${name}: header is not closed with '---'`);
  /** @type {Record<string, string>} */
  const header = {};
  for (const line of lines.slice(1, end)) {
    const stripped = line.replace(/#.*$/, "").trim();
    if (!stripped) continue;
    const m = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(stripped);
    if (!m?.[1] || m[2] === undefined)
      throw new Error(`${name}: cannot parse header line '${line}'`);
    header[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const bump = header.bump;
  if (!isBump(bump)) {
    throw new Error(`${name}: 'bump' must be one of ${BUMPS.join(", ")} (got '${bump}')`);
  }
  const body = lines
    .slice(end + 1)
    .join("\n")
    .trim();
  if (!body) throw new Error(`${name}: the description is empty`);
  return { bump, body };
}

/**
 * The highest bump of the changesets, or `null` for an empty list.
 * @param {readonly { bump: Bump }[]} changesets
 * @returns {Bump | null}
 */
export function highestBump(changesets) {
  return BUMPS.find((b) => changesets.some((c) => c.bump === b)) ?? null;
}

/**
 * The next version, or `null` when there is nothing to release.
 * @param {string} current
 * @param {readonly { bump: Bump }[]} changesets
 * @returns {string | null}
 */
export function nextVersion(current, changesets) {
  const bump = highestBump(changesets);
  return bump ? bumpVersion(current, bump) : null;
}

/** @type {Record<Bump, string>} */
const HEADINGS = { major: "Major changes", minor: "Minor changes", patch: "Patch changes" };

const CHANGESET_NAME = /^\d{14}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;

/**
 * Whether a changeset file follows `yyyyMMddHHmmss-<slug>.md`, the name that orders it.
 * @param {string} file
 */
export function isChangesetFileName(file) {
  return CHANGESET_NAME.test(file);
}

/**
 * The file name for a new changeset: the UTC time as `yyyyMMddHHmmss`, then up to six words of
 * `text` (the summary or a chosen slug) in lowercase ASCII, joined by `-`.
 * @param {Date} date
 * @param {string} text
 */
export function changesetFileName(date, text) {
  const stamp = date.toISOString().replace(/\D/g, "").slice(0, 14);
  const words = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 6);
  const slug = words.join("-").slice(0, 50).replace(/-+$/, "") || "change";
  return `${stamp}-${slug}.md`;
}

/**
 * Markdown release notes grouped by bump, one bullet per changeset, in the given order.
 * @param {readonly Changeset[]} changesets
 */
export function renderNotes(changesets) {
  /** @type {string[]} */
  const sections = [];
  for (const bump of BUMPS) {
    const items = changesets.filter((c) => c.bump === bump);
    if (items.length === 0) continue;
    const bullets = items.map((c) => {
      const [first, ...rest] = c.body.split("\n");
      return [`- ${first}`, ...rest.map((l) => (l.trim() ? `  ${l}` : ""))].join("\n");
    });
    sections.push(`### ${HEADINGS[bump]}\n\n${bullets.join("\n")}`);
  }
  return `${sections.join("\n\n")}\n`;
}

/**
 * The first line of the notes: their first bullet without the bullet, else the first text line.
 * @param {string} notes
 */
export function firstNote(notes) {
  const lines = notes.split(/\r?\n/).map((l) => l.trim());
  const bullet = lines.find((l) => l.startsWith("- "));
  if (bullet) return bullet.slice(2).trim();
  return lines.find((l) => l && !l.startsWith("#")) ?? "";
}

/**
 * Replaces the first `version = "..."` line inside `[section]` of a TOML text. Returns the text
 * unchanged when the section has no literal version (for example `version.workspace = true`).
 * @param {string} text
 * @param {string} section
 * @param {string} version
 */
export function setTomlVersion(text, section, version) {
  const header = new RegExp(`^\\[${escapeRegExp(section)}\\]\\s*$`, "m");
  const start = header.exec(text);
  if (!start) return text;
  const bodyStart = start.index + start[0].length;
  const next = text.slice(bodyStart).search(/^\[/m);
  const bodyEnd = next < 0 ? text.length : bodyStart + next;
  const body = text.slice(bodyStart, bodyEnd);
  const replaced = body.replace(/^(version\s*=\s*)"[^"]*"/m, `$1"${version}"`);
  return text.slice(0, bodyStart) + replaced + text.slice(bodyEnd);
}

/** The roadmap heading for work that is done but not released yet. */
export const ROADMAP_NEXT_HEADING = "## Done in the next release";

/**
 * Renames the roadmap's "Done in the next release" heading (or `heading`) to the released version:
 * `v0.6` for `0.6.0`, the full version for a patch release. Keeps the heading's level. Returns the
 * text unchanged without that heading.
 * @param {string} text
 * @param {string} version
 * @param {string} [heading]
 */
export function releaseRoadmap(text, version, heading = ROADMAP_NEXT_HEADING) {
  const v = parseSemver(version);
  if (!v) throw new Error(`'${version}' is not a valid X.Y.Z version`);
  const name = v.patch === 0 ? `v${v.major}.${v.minor}` : `v${formatSemver(v)}`;
  const level = /^#+/.exec(heading)?.[0] ?? "##";
  const pattern = new RegExp(`^${escapeRegExp(heading)}[ \\t]*$`, "m");
  return text.replace(pattern, `${level} Done in ${name}`);
}

/**
 * Replaces the top-level `"version"` string of a JSON text without reformatting the file.
 * @param {string} text
 * @param {string} version
 */
export function setJsonVersion(text, version) {
  if (!/^ {0,4}"version"\s*:\s*"[^"]*"/m.test(text)) throw new Error("no top-level version found");
  return text.replace(/^( {0,4}"version"\s*:\s*)"[^"]*"/m, `$1"${version}"`);
}

/**
 * Names of the workspace's own packages in a Cargo.lock: the ones without a `source`.
 * @param {string} text
 * @returns {string[]}
 */
export function localCargoPackages(text) {
  return text
    .split(/\[\[package\]\]\r?\n/)
    .slice(1)
    .filter((entry) => !/^source = /m.test(entry))
    .map((entry) => /^name = "([^"]+)"/m.exec(entry)?.[1])
    .filter((name) => name !== undefined);
}

/**
 * Sets the version of the named `[[package]]` entries in a Cargo.lock text.
 * @param {string} text
 * @param {readonly string[]} names
 * @param {string} version
 */
export function setCargoLockVersions(text, names, version) {
  return text.replace(
    /(\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = )"[^"]*"/g,
    /** @type {(whole: string, head: string, name: string) => string} */
    (whole, head, name) => (names.includes(name) ? `${head}"${version}"` : whole),
  );
}

/** @param {string} text */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// --- .changeset/config.json ---------------------------------------------------------------------

/**
 * The kinds of version files `version --write` can edit, with the extra keys each one takes.
 * @type {Readonly<Record<VersionFileType, readonly string[]>>}
 */
export const VERSION_FILE_TYPES = {
  // The top-level `"version"` of a JSON file (package.json, plugin.json, tauri.conf.json).
  json: [],
  // `version = "..."` in a TOML section; `section` defaults to `package`.
  toml: ["section"],
  // Every package of this repository (the ones without a `source`) in a Cargo.lock.
  "cargo-lock": [],
  // A roadmap heading (default `## Done in the next release`) becomes `## Done in vX.Y`.
  roadmap: ["heading"],
};

/**
 * @param {unknown} value
 * @returns {value is VersionFileType}
 */
function isVersionFileType(value) {
  return typeof value === "string" && Object.hasOwn(VERSION_FILE_TYPES, value);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses and checks `.changeset/config.json`. Throws with a message that names the bad entry.
 * @param {string} text
 * @param {string} [name] for error messages
 * @returns {Config}
 */
export function parseConfig(text, name = ".changeset/config.json") {
  /** @type {unknown} */
  let raw;
  try {
    raw = JSON.parse(stripBom(text));
  } catch (e) {
    throw new Error(`${name}: not valid JSON (${e instanceof Error ? e.message : e})`, {
      cause: e,
    });
  }
  if (!isObject(raw)) throw new Error(`${name}: must be a JSON object`);
  const files = raw.versionFiles ?? [];
  if (!Array.isArray(files)) throw new Error(`${name}: 'versionFiles' must be an array`);
  const versionFiles = files.map((/** @type {unknown} */ entry, i) => {
    const where = `${name}: versionFiles[${i}]`;
    if (!isObject(entry)) throw new Error(`${where} must be an object`);
    const { path, type, optional = false, ...options } = entry;
    if (
      typeof path !== "string" ||
      !path ||
      path.startsWith("/") ||
      /(^|[\\/])\.\.([\\/]|$)/.test(path)
    ) {
      throw new Error(`${where}: 'path' must be a relative path inside the repository`);
    }
    if (!isVersionFileType(type)) {
      throw new Error(
        `${where}: 'type' must be one of ${Object.keys(VERSION_FILE_TYPES).join(", ")}`,
      );
    }
    if (typeof optional !== "boolean") {
      throw new Error(`${where}: 'optional' must be true or false`);
    }
    /** @type {VersionFile} */
    const file = { path, type, optional };
    for (const [key, value] of Object.entries(options)) {
      if (!VERSION_FILE_TYPES[type].includes(key)) {
        throw new Error(`${where}: unknown key '${key}'`);
      }
      if (typeof value !== "string" || !value) {
        throw new Error(`${where}: '${key}' must be a string`);
      }
      if (key === "section") file.section = value;
      else if (key === "heading") file.heading = value;
    }
    return file;
  });
  return { versionFiles };
}

/**
 * Writes `version` into the text of one configured version file.
 * @param {Pick<VersionFile, "type" | "section" | "heading">} file
 * @param {string} text
 * @param {string} version
 * @returns {string}
 */
export function applyVersion(file, text, version) {
  if (!parseSemver(version)) throw new Error(`'${version}' is not a valid X.Y.Z version`);
  switch (file.type) {
    case "json":
      return setJsonVersion(text, version);
    case "toml":
      return setTomlVersion(text, file.section ?? "package", version);
    case "cargo-lock":
      return setCargoLockVersions(text, localCargoPackages(text), version);
    case "roadmap":
      return releaseRoadmap(text, version, file.heading);
    default:
      throw new Error(`unknown version file type '${file.type}'`);
  }
}
