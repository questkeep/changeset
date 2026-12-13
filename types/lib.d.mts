export type Bump = "major" | "minor" | "patch";
export type Semver = {
    major: number;
    minor: number;
    patch: number;
};
export type ChangeType = "breaking" | "security" | "feat" | "improve" | "perf" | "fix";
export type Changeset<A extends Record<string, unknown> = Record<string, unknown>> = {
    bump: Bump;
    type: ChangeType;
    attributes: Partial<A>;
    body: string;
};
export type AttributeDefinition<T = unknown> = {
    /**
     * Turns the header text into the value the extension's
     * other hooks get; throws an `Error` whose message says what is wrong. Called only when the key
     * is present.
     */
    parse: (value: string) => T;
    /**
     * Writes a parsed value back as header text (used by
     * `add` and `status`); default `String(value)`.
     */
    format?: (value: T) => string;
    /**
     * One line for the usage of `add`, like `<store,theme>`.
     */
    description?: string;
};
export type NotePart = {
    id: string;
    heading: string;
};
export type ChangesetExtension<A extends Record<string, unknown> = Record<string, unknown>> = {
    /**
     * header keys besides
     * `bump` and `type`
     */
    attributes?: { [K in keyof A]: AttributeDefinition<A[K]>; };
    /**
     * parts of the notes, in order, after the main one
     */
    parts?: NotePart[];
    /**
     * the id of the part a changeset
     * goes to; `undefined` keeps it in the main part
     */
    part?: (changeset: Changeset<A>) => string | undefined;
    /**
     * changes a bullet's text
     * (the body) before the pull requests and authors are appended, for example to add a tag
     */
    bullet?: (text: string, changeset: Changeset<A>) => string;
};
export type Extensions = {
    attributes: Record<string, AttributeDefinition>;
    parts: NotePart[];
    part: (changeset: Changeset) => string | undefined;
    bullet: (text: string, changeset: Changeset) => string;
};
export type NoteRef = {
    kind: "pr" | "commit";
    id: string;
    url?: string;
};
export type Provenance = {
    refs: NoteRef[];
    authors: string[];
};
export type NoteEntry = {
    type: ChangeType;
    part?: string;
    body: string;
    provenance?: Provenance;
};
export type VersionFileType = "json" | "toml" | "cargo-lock" | "roadmap";
export type VersionFile = {
    /**
     * relative to the project folder
     */
    path: string;
    type: VersionFileType;
    /**
     * a missing file is skipped instead of failing
     */
    optional: boolean;
    /**
     * `toml`: the section with the version (default `package`)
     */
    section?: string;
    /**
     * `roadmap`: the heading to rename (default {@link ROADMAP_NEXT_HEADING})
     */
    heading?: string;
};
export type Config = {
    versionFiles: VersionFile[];
    extensions: string[];
};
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
export declare const BUMPS: readonly Bump[];
/**
 * @param {unknown} value
 * @returns {value is Bump}
 */
export declare function isBump(value: unknown): value is Bump;
/**
 * Parses `X.Y.Z` (no prefix, no pre-release).
 * @param {string} text
 * @returns {Semver | null}
 */
export declare function parseSemver(text: string): Semver | null;
/** @param {Semver} v */
export declare function formatSemver(v: Semver): string;
/**
 * Negative, zero or positive like a sort comparator.
 * @param {Semver} a
 * @param {Semver} b
 */
export declare function compareSemver(a: Semver, b: Semver): number;
/**
 * @param {string | Semver} version
 * @param {Bump} bump
 * @returns {string}
 */
export declare function bumpVersion(version: string | Semver, bump: Bump): string;
/**
 * The highest semver among tags named `v<int>.<int>.<int>`; `0.0.0` when there is none.
 * @param {readonly string[]} tags
 */
export declare function currentVersionFromTags(tags: readonly string[]): string;
/**
 * The kinds of change, in the order of the release notes, with their headings.
 * @type {Readonly<Record<ChangeType, string>>}
 */
export declare const CHANGE_TYPES: Readonly<Record<ChangeType, string>>;
/**
 * @param {unknown} value
 * @returns {value is ChangeType}
 */
export declare function isChangeType(value: unknown): value is ChangeType;
/**
 * Parses one changeset file: a `---` delimited header followed by the release-note text. The
 * header has `bump: major|minor|patch`, `type: <one of CHANGE_TYPES>` and the `attributes` of the
 * project's extensions; any other key is refused. A trailing `# comment` is allowed.
 * @param {string} text
 * @param {string} [name] for error messages
 * @param {Readonly<Record<string, AttributeDefinition>>} [attributes]
 * @returns {Changeset}
 */
export declare function parseChangeset(text: string, name?: string, attributes?: Readonly<Record<string, AttributeDefinition>>): Changeset;
/**
 * The header of a new changeset file, with the closing `---`. `attributes` are header texts.
 * @param {Bump} bump
 * @param {ChangeType} type
 * @param {Readonly<Record<string, string>>} [attributes]
 */
export declare function changesetHeader(bump: Bump, type: ChangeType, attributes?: Readonly<Record<string, string>>): string;
/**
 * Header text of an attribute's parsed value, through its `format` hook.
 * @param {AttributeDefinition} definition
 * @param {unknown} value
 */
export declare function formatAttribute(definition: AttributeDefinition, value: unknown): string;
/**
 * Returns the attribute unchanged; only for its types: `format` gets what `parse` returns, and
 * {@link defineExtension} gives the hooks that type.
 * @template T
 * @param {AttributeDefinition<T>} attribute
 * @returns {AttributeDefinition<T>}
 */
export declare function defineAttribute<T>(attribute: AttributeDefinition<T>): AttributeDefinition<T>;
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
export declare function defineExtension<A extends Record<string, unknown>>(extension: ChangesetExtension<A>): ChangesetExtension<A>;
/** No extensions: the main part only, bullets as written. */
export declare const NO_EXTENSIONS: Extensions;
/**
 * Checks the default exports of a project's extension modules and combines them. Fails with the
 * module's name on a malformed hook, an attribute that two modules (or the built-in keys) define,
 * or a part id used twice.
 * @param {readonly { name: string, extension: unknown }[]} modules
 * @returns {Extensions}
 */
export declare function combineExtensions(modules: readonly {
    name: string;
    extension: unknown;
}[]): Extensions;
/**
 * The bullets of the changesets: their part and text from the extensions, their provenance as
 * given. Fails on a part id no extension declared.
 * @param {readonly (Changeset & { file?: string, provenance?: Provenance })[]} changesets
 * @param {Extensions} [extensions]
 * @returns {NoteEntry[]}
 */
export declare function noteEntries(changesets: readonly (Changeset & {
    file?: string;
    provenance?: Provenance;
})[], extensions?: Extensions): NoteEntry[];
/**
 * The highest bump of the changesets, or `null` for an empty list.
 * @param {readonly { bump: Bump }[]} changesets
 * @returns {Bump | null}
 */
export declare function highestBump(changesets: readonly {
    bump: Bump;
}[]): Bump | null;
/**
 * The next version, or `null` when there is nothing to release.
 * @param {string} current
 * @param {readonly { bump: Bump }[]} changesets
 * @returns {string | null}
 */
export declare function nextVersion(current: string, changesets: readonly {
    bump: Bump;
}[]): string | null;
/**
 * Whether a changeset file follows `yyyyMMddHHmmss-<slug>.md`, the name that orders it.
 * @param {string} file
 */
export declare function isChangesetFileName(file: string): boolean;
/**
 * The file name for a new changeset: the UTC time as `yyyyMMddHHmmss`, then up to six words of
 * `text` (the summary or a chosen slug) in lowercase ASCII, joined by `-`.
 * @param {Date} date
 * @param {string} text
 */
export declare function changesetFileName(date: Date, text: string): string;
/**
 * Markdown release notes: the main part's changes grouped by type, then each further part under
 * its heading (`###`), grouped the same way one level down. One bullet per entry, in the given
 * order within a section, followed by its pull requests, commits and authors when known. Parts
 * without entries are left out.
 * @param {readonly NoteEntry[]} entries
 * @param {readonly NotePart[]} [parts]
 */
export declare function renderNotes(entries: readonly NoteEntry[], parts?: readonly NotePart[]): string;
/** The `--format` of `git log --name-status` that {@link parseGitLog} reads. */
export declare const GIT_LOG_FORMAT = "%x1e%H%x1f%an";
/**
 * Parses `git log --name-status --format=${GIT_LOG_FORMAT}` output into commits, oldest first,
 * each with the path the file had in that commit (the new one for a rename; `""` when the status
 * line is missing).
 * @param {string} text
 * @returns {{ sha: string, name: string, path: string }[]}
 */
export declare function parseGitLog(text: string): {
    sha: string;
    name: string;
    path: string;
}[];
/**
 * The text of a changeset file without its header: what the notes show.
 * @param {string} text
 */
export declare function changesetBody(text: string): string;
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
export declare function commitsChangingText<C extends {
    sha: string;
}>(commits: readonly C[], texts: readonly (string | null)[]): C[];
/**
 * `owner/name` of a GitHub remote URL (https or ssh), or `null` for any other host.
 * @param {string} url
 */
export declare function githubRepoFromRemote(url: string): string | null;
/**
 * A GraphQL query for the author login and the merged pull requests of each commit (aliases `c0`,
 * `c1`, ...). The owner and name are variables; the hashes are checked hex.
 * @param {readonly string[]} shas
 */
export declare function commitsQuery(shas: readonly string[]): string;
export type CommitInfo = {
    login: string | null;
    pr: {
        number: number;
        url: string;
    } | null;
};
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
export declare function parseCommitsResponse(response: unknown, shas: readonly string[]): Map<string, CommitInfo>;
/**
 * The provenance of one changeset from the commits that added or changed it (oldest first): each
 * pull request once, commits outside a pull request by their first seven characters, and every
 * author once (`@login`, else the escaped git name).
 * @param {readonly { sha: string, name: string }[]} commits
 * @param {ReadonlyMap<string, CommitInfo>} info what GitHub knows, empty without a token
 * @param {string | null} commitUrl the URL a commit hash is appended to, or `null` for no links
 * @returns {Provenance}
 */
export declare function provenanceOf(commits: readonly {
    sha: string;
    name: string;
}[], info: ReadonlyMap<string, CommitInfo>, commitUrl: string | null): Provenance;
/**
 * The first line of the notes: their first bullet without the bullet, else the first text line.
 * @param {string} notes
 */
export declare function firstNote(notes: string): string;
/**
 * Replaces the first `version = "..."` line inside `[section]` of a TOML text. Returns the text
 * unchanged when the section has no literal version (for example `version.workspace = true`).
 * @param {string} text
 * @param {string} section
 * @param {string} version
 */
export declare function setTomlVersion(text: string, section: string, version: string): string;
/** The roadmap heading for work that is done but not released yet. */
export declare const ROADMAP_NEXT_HEADING = "## Done in the next release";
/**
 * Renames the roadmap's "Done in the next release" heading (or `heading`) to the released version:
 * `v0.6` for `0.6.0`, the full version for a patch release. Keeps the heading's level. Returns the
 * text unchanged without that heading.
 * @param {string} text
 * @param {string} version
 * @param {string} [heading]
 */
export declare function releaseRoadmap(text: string, version: string, heading?: string): string;
/**
 * Replaces the top-level `"version"` string of a JSON text without reformatting the file.
 * @param {string} text
 * @param {string} version
 */
export declare function setJsonVersion(text: string, version: string): string;
/**
 * Names of the workspace's own packages in a Cargo.lock: the ones without a `source`.
 * @param {string} text
 * @returns {string[]}
 */
export declare function localCargoPackages(text: string): string[];
/**
 * Sets the version of the named `[[package]]` entries in a Cargo.lock text.
 * @param {string} text
 * @param {readonly string[]} names
 * @param {string} version
 */
export declare function setCargoLockVersions(text: string, names: readonly string[], version: string): string;
/**
 * The kinds of version files `version --write` can edit, with the extra keys each one takes.
 * @type {Readonly<Record<VersionFileType, readonly string[]>>}
 */
export declare const VERSION_FILE_TYPES: Readonly<Record<VersionFileType, readonly string[]>>;
/**
 * Parses and checks `.changeset/config.json`. Throws with a message that names the bad entry.
 * @param {string} text
 * @param {string} [name] for error messages
 * @returns {Config}
 */
export declare function parseConfig(text: string, name?: string): Config;
/**
 * Writes `version` into the text of one configured version file.
 * @param {Pick<VersionFile, "type" | "section" | "heading">} file
 * @param {string} text
 * @param {string} version
 * @returns {string}
 */
export declare function applyVersion(file: Pick<VersionFile, "type" | "section" | "heading">, text: string, version: string): string;
