// @ts-check
// Pure helpers of the changeset tool. No I/O here, so everything is unit-tested (see
// test/lib.test.mjs). Projects import these from `@questkeep/changeset` for their own release
// scripts. Only `node:` built-ins are used anywhere in this package.

/** @typedef {"major" | "minor" | "patch"} Bump */
/** @typedef {{ major: number, minor: number, patch: number }} Semver */
/** @typedef {"breaking" | "security" | "feat" | "improve" | "perf" | "fix"} ChangeType */
/**
 * One changeset file. `attributes` holds the header keys extensions add, parsed by them; a key the
 * file does not have is missing. `A` names the attributes' types for an extension's hooks.
 * @template {Record<string, unknown>} [A=Record<string, unknown>]
 * @typedef {{ bump: Bump, type: ChangeType, attributes: Partial<A>, body: string }} Changeset
 */
/**
 * A header key an extension adds to changesets, whose parsed value is a `T`.
 * @template [T=unknown]
 * @typedef {object} AttributeDefinition
 * @property {(value: string) => T} parse Turns the header text into the value the extension's
 *   other hooks get; throws an `Error` whose message says what is wrong. Called only when the key
 *   is present.
 * @property {(value: T) => string} [format] Writes a parsed value back as header text (used by
 *   `add` and `status`); default `String(value)`.
 * @property {string} [description] One line for the usage of `add`, like `<store,theme>`.
 */
/**
 * A part of the release notes after the main one, with its own heading and the same type sections.
 * @typedef {{ id: string, heading: string }} NotePart
 */
/**
 * What a project adds to the tool: a module named in `extensions` of `.changeset/config.json`
 * whose default export is this object. Every hook is optional. `A` maps each attribute to the type
 * its `parse` returns; {@link defineExtension} infers it.
 * @template {Record<string, unknown>} [A=Record<string, unknown>]
 * @typedef {object} ChangesetExtension
 * @property {{ [K in keyof A]: AttributeDefinition<A[K]> }} [attributes] header keys besides
 *   `bump` and `type`
 * @property {NotePart[]} [parts] parts of the notes, in order, after the main one
 * @property {(changeset: Changeset<A>) => string | undefined} [part] the id of the part a changeset
 *   goes to; `undefined` keeps it in the main part
 * @property {(text: string, changeset: Changeset<A>) => string} [bullet] changes a bullet's text
 *   (the body) before the pull requests and authors are appended, for example to add a tag
 */
/**
 * The extensions of a project, combined: every attribute and part, the first `part` answer that
 * is not `undefined`, and the `bullet` hooks one after the other.
 * @typedef {object} Extensions
 * @property {Record<string, AttributeDefinition>} attributes
 * @property {NotePart[]} parts
 * @property {(changeset: Changeset) => string | undefined} part
 * @property {(text: string, changeset: Changeset) => string} bullet
 */
/**
 * A pull request (`#12`) or a commit made outside one (its first seven characters).
 * @typedef {{ kind: "pr" | "commit", id: string, url?: string }} NoteRef
 */
/**
 * Where a changeset came from: the pull requests and commits that added or changed it, oldest
 * first, and their authors (`@login`, or the git name when the login is unknown).
 * @typedef {{ refs: NoteRef[], authors: string[] }} Provenance
 */
/**
 * One bullet of the notes: its section, its part (`undefined` for the main one), its text and
 * where it came from.
 * @typedef {{ type: ChangeType, part?: string, body: string, provenance?: Provenance }} NoteEntry
 */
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
/** @typedef {{ versionFiles: VersionFile[], extensions: string[] }} Config */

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
 * The kinds of change, in the order of the release notes, with their headings.
 * @type {Readonly<Record<ChangeType, string>>}
 */
export const CHANGE_TYPES = {
  breaking: "⚠️ Breaking changes",
  security: "🔒 Security",
  feat: "✨ New features",
  improve: "💎 Improvements",
  perf: "⚡ Performance",
  fix: "🐛 Bug fixes",
};

/**
 * @param {unknown} value
 * @returns {value is ChangeType}
 */
export function isChangeType(value) {
  return typeof value === "string" && Object.hasOwn(CHANGE_TYPES, value);
}

/** The header keys every changeset has. */
const BUILT_IN_KEYS = ["bump", "type"];

/** @param {unknown} e */
function errorMessage(e) {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Parses one changeset file: a `---` delimited header followed by the release-note text. The
 * header has `bump: major|minor|patch`, `type: <one of CHANGE_TYPES>` and the `attributes` of the
 * project's extensions; any other key is refused. A trailing `# comment` is allowed.
 * @param {string} text
 * @param {string} [name] for error messages
 * @param {Readonly<Record<string, AttributeDefinition>>} [attributes]
 * @returns {Changeset}
 */
export function parseChangeset(text, name = "changeset", attributes = {}) {
  const lines = stripBom(text).split(/\r?\n/);
  if (lines[0]?.trim() !== "---") throw new Error(`${name}: must start with a '---' header`);
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) throw new Error(`${name}: header is not closed with '---'`);
  const keys = [...BUILT_IN_KEYS, ...Object.keys(attributes)];
  /** @type {Record<string, string>} */
  const header = {};
  for (const line of lines.slice(1, end)) {
    const stripped = line.replace(/#.*$/, "").trim();
    if (!stripped) continue;
    const m = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(stripped);
    if (!m?.[1] || m[2] === undefined)
      throw new Error(`${name}: cannot parse header line '${line}'`);
    if (!keys.includes(m[1])) {
      throw new Error(`${name}: unknown header key '${m[1]}' (expected ${keys.join(", ")})`);
    }
    header[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  const bump = header.bump;
  if (!isBump(bump)) {
    throw new Error(`${name}: 'bump' must be one of ${BUMPS.join(", ")} (got '${bump}')`);
  }
  const type = header.type;
  if (!isChangeType(type)) {
    throw new Error(
      `${name}: 'type' must be one of ${Object.keys(CHANGE_TYPES).join(", ")} (got '${type}')`,
    );
  }
  /** @type {Record<string, unknown>} */
  const parsed = {};
  for (const [key, definition] of Object.entries(attributes)) {
    const raw = header[key];
    if (raw === undefined) continue;
    try {
      parsed[key] = definition.parse(raw);
    } catch (e) {
      throw new Error(`${name}: '${key}': ${errorMessage(e)}`, { cause: e });
    }
  }
  const body = lines
    .slice(end + 1)
    .join("\n")
    .trim();
  if (!body) throw new Error(`${name}: the description is empty`);
  return { bump, type, attributes: parsed, body };
}

/**
 * The header of a new changeset file, with the closing `---`. `attributes` are header texts.
 * @param {Bump} bump
 * @param {ChangeType} type
 * @param {Readonly<Record<string, string>>} [attributes]
 */
export function changesetHeader(bump, type, attributes = {}) {
  const lines = ["---", `bump: ${bump}`, `type: ${type}`];
  for (const [key, value] of Object.entries(attributes)) lines.push(`${key}: ${value}`);
  lines.push("---");
  return `${lines.join("\n")}\n`;
}

/**
 * Header text of an attribute's parsed value, through its `format` hook.
 * @param {AttributeDefinition} definition
 * @param {unknown} value
 */
export function formatAttribute(definition, value) {
  return definition.format ? definition.format(value) : String(value);
}

// --- Extensions ---------------------------------------------------------------------------------

/**
 * Returns the attribute unchanged; only for its types: `format` gets what `parse` returns, and
 * {@link defineExtension} gives the hooks that type.
 * @template T
 * @param {AttributeDefinition<T>} attribute
 * @returns {AttributeDefinition<T>}
 */
export function defineAttribute(attribute) {
  return attribute;
}

/**
 * Returns the extension unchanged; only for its types: the hooks' `changeset.attributes` get the
 * types of the attributes made with {@link defineAttribute}.
 * @example
 * const area = defineAttribute({ parse: (text) => text.split(","), format: (a) => a.join(",") });
 * export default defineExtension({
 *   attributes: { area },
 *   bullet: (text, changeset) => changeset.attributes.area ? `[${changeset.attributes.area.join(", ")}] ${text}` : text,
 * });
 * @template {Record<string, unknown>} A
 * @param {ChangesetExtension<A>} extension
 * @returns {ChangesetExtension<A>}
 */
export function defineExtension(extension) {
  return extension;
}

/** No extensions: the main part only, bullets as written. */
export const NO_EXTENSIONS = combineExtensions([]);

/**
 * Checks the default exports of a project's extension modules and combines them. Fails with the
 * module's name on a malformed hook, an attribute that two modules (or the built-in keys) define,
 * or a part id used twice.
 * @param {readonly { name: string, extension: unknown }[]} modules
 * @returns {Extensions}
 */
export function combineExtensions(modules) {
  /** @type {Record<string, AttributeDefinition>} */
  const attributes = {};
  /** @type {NotePart[]} */
  const parts = [];
  /** @type {((changeset: Changeset) => string | undefined)[]} */
  const partHooks = [];
  /** @type {((text: string, changeset: Changeset) => string)[]} */
  const bulletHooks = [];
  for (const { name, extension } of modules) {
    if (!isObject(extension)) throw new Error(`${name}: the default export must be an object`);
    const known = ["attributes", "parts", "part", "bullet"];
    for (const key of Object.keys(extension)) {
      if (!known.includes(key)) {
        throw new Error(`${name}: unknown key '${key}' (expected ${known.join(", ")})`);
      }
    }
    const attrs = extension.attributes ?? {};
    if (!isObject(attrs)) throw new Error(`${name}: 'attributes' must be an object`);
    for (const [key, definition] of Object.entries(attrs)) {
      if (!/^[A-Za-z_-]+$/.test(key))
        throw new Error(`${name}: '${key}' is not a valid header key`);
      if (BUILT_IN_KEYS.includes(key) || Object.hasOwn(attributes, key)) {
        throw new Error(`${name}: the attribute '${key}' is already defined`);
      }
      if (!isObject(definition) || typeof definition.parse !== "function") {
        throw new Error(`${name}: attribute '${key}' needs a parse(value) function`);
      }
      if (definition.format !== undefined && typeof definition.format !== "function") {
        throw new Error(`${name}: attribute '${key}': 'format' must be a function`);
      }
      if (definition.description !== undefined && typeof definition.description !== "string") {
        throw new Error(`${name}: attribute '${key}': 'description' must be a string`);
      }
      attributes[key] = /** @type {AttributeDefinition} */ (/** @type {unknown} */ (definition));
    }
    const ownParts = extension.parts ?? [];
    if (!Array.isArray(ownParts)) throw new Error(`${name}: 'parts' must be an array`);
    for (const part of ownParts) {
      if (!isObject(part) || typeof part.id !== "string" || !part.id) {
        throw new Error(`${name}: every part needs an 'id'`);
      }
      if (typeof part.heading !== "string" || !part.heading) {
        throw new Error(`${name}: part '${part.id}' needs a 'heading'`);
      }
      if (parts.some((p) => p.id === part.id)) {
        throw new Error(`${name}: the part '${part.id}' is already defined`);
      }
      parts.push({ id: part.id, heading: part.heading });
    }
    for (const hook of /** @type {const} */ (["part", "bullet"])) {
      if (extension[hook] !== undefined && typeof extension[hook] !== "function") {
        throw new Error(`${name}: '${hook}' must be a function`);
      }
    }
    if (typeof extension.part === "function") {
      partHooks.push(/** @type {(changeset: Changeset) => string | undefined} */ (extension.part));
    }
    if (typeof extension.bullet === "function") {
      bulletHooks.push(
        /** @type {(text: string, changeset: Changeset) => string} */ (extension.bullet),
      );
    }
  }
  return {
    attributes,
    parts,
    part: (changeset) => {
      for (const hook of partHooks) {
        const id = hook(changeset);
        if (id !== undefined) return id;
      }
      return undefined;
    },
    bullet: (text, changeset) => bulletHooks.reduce((t, hook) => hook(t, changeset), text),
  };
}

/**
 * The bullets of the changesets: their part and text from the extensions, their provenance as
 * given. Fails on a part id no extension declared.
 * @param {readonly (Changeset & { file?: string, provenance?: Provenance })[]} changesets
 * @param {Extensions} [extensions]
 * @returns {NoteEntry[]}
 */
export function noteEntries(changesets, extensions = NO_EXTENSIONS) {
  return changesets.map((c) => {
    const part = extensions.part(c);
    if (part !== undefined && !extensions.parts.some((p) => p.id === part)) {
      throw new Error(
        `${c.file ?? "a changeset"}: the extensions put it in an unknown part '${part}'`,
      );
    }
    const body = extensions.bullet(c.body, c);
    if (typeof body !== "string" || !body.trim()) {
      throw new Error(`${c.file ?? "a changeset"}: the extensions left an empty bullet`);
    }
    /** @type {NoteEntry} */
    const entry = { type: c.type, body };
    if (part !== undefined) entry.part = part;
    if (c.provenance) entry.provenance = c.provenance;
    return entry;
  });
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
 * Escapes the characters that would turn a git author name into markdown.
 * @param {string} text
 */
function escapeMarkdown(text) {
  return text.replace(/[\\`*_[\]<>#|~]/g, "\\$&");
}

/** @param {NoteRef} ref */
function formatRef(ref) {
  const text = ref.kind === "pr" ? `#${ref.id}` : `\`${ref.id}\``;
  return ref.url ? `[${text}](${ref.url})` : text;
}

/**
 * The text after a bullet: ` (#12, abc1234) by @a, @b`, or nothing without a provenance.
 * @param {Provenance | undefined} provenance
 */
function provenanceSuffix(provenance) {
  if (!provenance) return "";
  let suffix = "";
  if (provenance.refs.length > 0) suffix += ` (${provenance.refs.map(formatRef).join(", ")})`;
  if (provenance.authors.length > 0) suffix += ` by ${provenance.authors.join(", ")}`;
  return suffix;
}

/**
 * One bullet: the body (more lines indented) with the provenance at the end.
 * @param {NoteEntry} entry
 */
function renderBullet(entry) {
  const lines = entry.body.split("\n");
  lines[lines.length - 1] += provenanceSuffix(entry.provenance);
  const [first, ...rest] = lines;
  return [`- ${first}`, ...rest.map((l) => (l.trim() ? `  ${l}` : ""))].join("\n");
}

/**
 * The sections of one part: one per type in {@link CHANGE_TYPES} order, empty ones left out.
 * @param {readonly NoteEntry[]} entries
 * @param {string} level the heading's `#`s
 */
function typeSections(entries, level) {
  /** @type {string[]} */
  const sections = [];
  for (const [type, heading] of Object.entries(CHANGE_TYPES)) {
    const items = entries.filter((c) => c.type === type);
    if (items.length === 0) continue;
    sections.push(`${level} ${heading}\n\n${items.map(renderBullet).join("\n")}`);
  }
  return sections;
}

/**
 * Markdown release notes: the main part's changes grouped by type, then each further part under
 * its heading (`###`), grouped the same way one level down. One bullet per entry, in the given
 * order within a section, followed by its pull requests, commits and authors when known. Parts
 * without entries are left out.
 * @param {readonly NoteEntry[]} entries
 * @param {readonly NotePart[]} [parts]
 */
export function renderNotes(entries, parts = []) {
  const sections = typeSections(
    entries.filter((e) => e.part === undefined),
    "###",
  );
  for (const part of parts) {
    const own = typeSections(
      entries.filter((e) => e.part === part.id),
      "####",
    );
    if (own.length > 0) sections.push(`### ${part.heading}`, ...own);
  }
  return `${sections.join("\n\n")}\n`;
}

// --- Where a changeset came from ----------------------------------------------------------------

/** The `--format` of `git log --name-status` that {@link parseGitLog} reads. */
export const GIT_LOG_FORMAT = "%x1e%H%x1f%an";

/**
 * Parses `git log --name-status --format=${GIT_LOG_FORMAT}` output into commits, oldest first,
 * each with the path the file had in that commit (the new one for a rename; `""` when the status
 * line is missing).
 * @param {string} text
 * @returns {{ sha: string, name: string, path: string }[]}
 */
export function parseGitLog(text) {
  /** @type {{ sha: string, name: string, path: string }[]} */
  const commits = [];
  for (const record of text.split("\x1e")) {
    const [head = "", ...lines] = record.trim().split(/\r?\n/);
    const [sha = "", name = "", ...rest] = head.split("\x1f");
    if (rest.length > 0 || !/^[0-9a-f]{40,64}$/.test(sha)) continue;
    const status = lines.findLast((l) => l.includes("\t"));
    commits.push({ sha, name: name.trim(), path: status?.split("\t").at(-1)?.trim() ?? "" });
  }
  return commits.toReversed();
}

/**
 * The text of a changeset file without its header: what the notes show.
 * @param {string} text
 */
export function changesetBody(text) {
  const lines = stripBom(text).split(/\r?\n/);
  const end =
    lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
  return lines
    .slice(end + 1)
    .join("\n")
    .trim();
}

/**
 * The commits that count for a changeset's references: the one that added it, and every later one
 * that changed its text. Commits that only changed the header (a `type` added, a bump raised) or
 * only renamed the file are left out. `texts[i]` is the file as commit `i` left it (oldest
 * first), `null` when it can't be read: such a commit counts.
 * @template {{ sha: string }} C
 * @param {readonly C[]} commits
 * @param {readonly (string | null)[]} texts
 * @returns {C[]}
 */
export function commitsChangingText(commits, texts) {
  /** @type {string | null} */
  let previous = null;
  return commits.filter((_, i) => {
    const text = texts[i];
    if (text === null || text === undefined) {
      previous = null;
      return true;
    }
    const body = changesetBody(text);
    const counts = previous === null || body !== previous;
    previous = body;
    return counts;
  });
}

/**
 * `owner/name` of a GitHub remote URL (https or ssh), or `null` for any other host.
 * @param {string} url
 */
export function githubRepoFromRemote(url) {
  const m =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(
      url.trim(),
    );
  return m?.[1] ?? null;
}

/**
 * A GraphQL query for the author login and the merged pull requests of each commit (aliases `c0`,
 * `c1`, ...). The owner and name are variables; the hashes are checked hex.
 * @param {readonly string[]} shas
 */
export function commitsQuery(shas) {
  const fields = shas.map((sha, i) => {
    if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`not a commit hash: '${sha}'`);
    return `c${i}: object(oid: "${sha}") { ... on Commit { author { user { login } } associatedPullRequests(first: 10) { nodes { number url merged } } } }`;
  });
  return `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join(" ")} } }`;
}

/**
 * What GitHub knows about a commit: its author's login and the pull request that merged it.
 * @typedef {{ login: string | null, pr: { number: number, url: string } | null }} CommitInfo
 */

/**
 * Reads the answer to {@link commitsQuery}. A commit GitHub does not know is left out. Of several
 * merged pull requests the first one wins (the one that brought the commit in).
 * @param {unknown} response
 * @param {readonly string[]} shas
 * @returns {Map<string, CommitInfo>}
 */
export function parseCommitsResponse(response, shas) {
  if (!isObject(response)) throw new Error("GitHub's answer is not a JSON object");
  if (Array.isArray(response.errors) && response.errors.length > 0) {
    const messages = response.errors.map((e) => (isObject(e) ? String(e.message) : String(e)));
    throw new Error(`GitHub: ${messages.join("; ")}`);
  }
  const data = isObject(response.data) ? response.data : null;
  const repository = data && isObject(data.repository) ? data.repository : null;
  if (!repository) throw new Error("GitHub's answer has no repository");
  /** @type {Map<string, CommitInfo>} */
  const result = new Map();
  shas.forEach((sha, i) => {
    const commit = repository[`c${i}`];
    if (!isObject(commit)) return;
    const author = isObject(commit.author) ? commit.author : null;
    const user = author && isObject(author.user) ? author.user : null;
    const login = user && typeof user.login === "string" ? user.login : null;
    const prs = isObject(commit.associatedPullRequests)
      ? commit.associatedPullRequests.nodes
      : null;
    /** @type {CommitInfo["pr"]} */
    let pr = null;
    for (const node of Array.isArray(prs) ? prs : []) {
      if (!isObject(node) || node.merged !== true) continue;
      if (typeof node.number !== "number" || typeof node.url !== "string") continue;
      if (!pr || node.number < pr.number) pr = { number: node.number, url: node.url };
    }
    result.set(sha, { login, pr });
  });
  return result;
}

/**
 * The provenance of one changeset from the commits that added or changed it (oldest first): each
 * pull request once, commits outside a pull request by their first seven characters, and every
 * author once (`@login`, else the escaped git name).
 * @param {readonly { sha: string, name: string }[]} commits
 * @param {ReadonlyMap<string, CommitInfo>} info what GitHub knows, empty without a token
 * @param {string | null} commitUrl the URL a commit hash is appended to, or `null` for no links
 * @returns {Provenance}
 */
export function provenanceOf(commits, info, commitUrl) {
  /** @type {NoteRef[]} */
  const refs = [];
  /** @type {string[]} */
  const authors = [];
  for (const commit of commits) {
    const known = info.get(commit.sha);
    if (known?.pr) {
      const id = String(known.pr.number);
      if (!refs.some((r) => r.kind === "pr" && r.id === id)) {
        refs.push({ kind: "pr", id, url: known.pr.url });
      }
    } else {
      /** @type {NoteRef} */
      const ref = { kind: "commit", id: commit.sha.slice(0, 7) };
      if (commitUrl) ref.url = `${commitUrl}${commit.sha}`;
      refs.push(ref);
    }
    const author = known?.login ? `@${known.login}` : escapeMarkdown(commit.name);
    if (author && !authors.includes(author)) authors.push(author);
  }
  return { refs, authors };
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
  const extensions = raw.extensions ?? [];
  if (!Array.isArray(extensions)) throw new Error(`${name}: 'extensions' must be an array`);
  extensions.forEach((/** @type {unknown} */ entry, i) => {
    if (typeof entry !== "string" || !isRelativePath(entry) || !/\.m?js$/.test(entry)) {
      throw new Error(
        `${name}: extensions[${i}] must be the relative path of a .mjs or .js file inside the repository`,
      );
    }
  });
  const versionFiles = files.map((/** @type {unknown} */ entry, i) => {
    const where = `${name}: versionFiles[${i}]`;
    if (!isObject(entry)) throw new Error(`${where} must be an object`);
    const { path, type, optional = false, ...options } = entry;
    if (typeof path !== "string" || !isRelativePath(path)) {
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
  return { versionFiles, extensions: /** @type {string[]} */ (extensions) };
}

/**
 * A path relative to the project that stays inside it.
 * @param {string} path
 */
function isRelativePath(path) {
  return (
    path !== "" &&
    !/^[\\/]/.test(path) &&
    !/^[A-Za-z]:/.test(path) &&
    !/(^|[\\/])\.\.([\\/]|$)/.test(path)
  );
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
