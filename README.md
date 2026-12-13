# @questkeep/changeset

Changesets for [Questkeep](https://github.com/questkeep/questkeep) and its plugins. Every
user-visible change adds a small markdown file to `.changeset/`. When you release, the tool turns
the pending files into the next version and the release notes, writes the version into the project
files and deletes the files it released. The release notes group the changes by type and name the
pull requests (or commits) and authors of each change. A project can add its own header keys and
parts of the notes with an [extension](#extensions).

It has no dependencies and needs Node 22 or later and git.

## Install

```sh
pnpm add -D @questkeep/changeset
```

```json
{
  "scripts": { "changeset": "questkeep-changeset" }
}
```

## Changesets

```md
---
bump: minor # major | minor | patch
type: feat # breaking | security | feat | improve | perf | fix
---

Add Epic, GOG and Xbox providers.
```

- `bump` is required. The release uses the highest bump of all pending files
  (major > minor > patch). Below 1.0 this is plain semver too: `major` on 0.x goes to 1.0.0.
- `type` is required. It picks the section of the notes, which come in this order:

  | `type`     | Section             | For                                                                        |
  | ---------- | ------------------- | -------------------------------------------------------------------------- |
  | `breaking` | ⚠️ Breaking changes | Something works differently or is refused now, and people may have to act. |
  | `security` | 🔒 Security         | A hole closed, a check added, privacy protected.                           |
  | `feat`     | ✨ New features     | Something that could not be done before.                                   |
  | `improve`  | 💎 Improvements     | An existing feature works better or is clearer, without being a fix.       |
  | `perf`     | ⚡ Performance      | Only faster or lighter.                                                    |
  | `fix`      | 🐛 Bug fixes        | Something was wrong and works as meant now.                                |

  A change that fits several takes the first of them in this order. A change with parts of
  different types is several changesets.

- The body is the release-note text: one bullet in the notes. It may have more lines.
- Other header keys are refused unless an [extension](#extensions) defines them, so a typo fails
  `check`.
- The file name is `yyyyMMddHHmmss-<slug>.md` (UTC time, then a few lowercase words). It sets the
  order of the notes within each section. `add` creates it; `check` fails on other names.
- `.changeset/README.md` is ignored, so a project can explain its own rules there.

## Pull requests and authors

`plan` and `notes` end each bullet with where the changeset came from:

```md
- Fix a crash. ([#12](…/pull/12), [`abc1234`](…/commit/abc1234…)) by @octo, @jane
```

- The commit that added the changeset counts, and every later one that changed its text, following
  renames (`git log --follow`, merge commits left out). A commit that only changed the header (say,
  added a `type` to every pending file) or only renamed the file does not.
- A commit that came in through a pull request is named by the pull request (once, however many
  of its commits touched the file); any other by its first seven characters.
- Authors are GitHub logins (`@octo`), each once. Without a login (no GitHub account for the
  commit's email) the git name is used.
- The pull requests and logins come from GitHub's GraphQL API and need a token in `GITHUB_TOKEN`
  or `GH_TOKEN` (in Actions: `github.token` with `contents: read` and `pull-requests: read`).
  Without one the notes name commits and git names, and the command says so. The repository is
  `GITHUB_REPOSITORY`, else the `origin` remote on github.com; for any other host the commits
  are not linked.
- The commits need the full history: on a shallow clone the command fails (`actions/checkout`
  needs `fetch-depth: 0`). A changeset that is not committed yet gets no references.
- An error from GitHub fails the command rather than writing notes without the pull requests.

## Commands

The tool works on the project whose `.changeset/` folder is nearest above the current folder (else
the top folder of the git repository). The current version is the highest `vX.Y.Z` git tag, or
`0.0.0` without one.

| Command                                                                  | What it does                                                                                                                                                                                                            |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add <bump> <type> "<summary>" [--<attribute> <value>] [--slug <words>]` | Creates a changeset. Each attribute an extension defines is an option. `--slug` picks the words of the file name (default: the start of the summary).                                                                   |
| `status`                                                                 | Current version, pending changesets, next version; warns about badly named files.                                                                                                                                       |
| `check`                                                                  | Fails on a malformed changeset (also a missing `type`, an unknown header key or a value an extension refuses), a broken extension, a file name without the timestamp, or a bad `config.json`. For quality gates and CI. |
| `dev-version`                                                            | Prints the version the pending changesets will release, else the current one. For dev builds.                                                                                                                           |
| `plan --out-dir <dir> [--github-output]`                                 | For release workflows: writes `notes.md` and `consumed.txt` (the released files) to `<dir>` when there is a release. `--github-output` adds `has_release`, `current` and `version` to `$GITHUB_OUTPUT`.                 |
| `version --write <X.Y.Z>`                                                | Writes the version into the files listed in `.changeset/config.json`.                                                                                                                                                   |
| `notes --out <file>`                                                     | Writes the release notes of the pending changesets.                                                                                                                                                                     |
| `consume [--list <file>]`                                                | Deletes the changesets named in the list (one per line, as `plan` writes it), or all pending ones. Changesets added after the plan stay.                                                                                |

## `.changeset/config.json`

Lists the files that carry the version, for `version --write`, and the project's
[extensions](#extensions):

```json
{
  "versionFiles": [
    { "path": "plugin.json", "type": "json" },
    { "path": "Cargo.toml", "type": "toml", "section": "workspace.package", "optional": true },
    { "path": "Cargo.lock", "type": "cargo-lock", "optional": true },
    { "path": "docs/ROADMAP.md", "type": "roadmap" }
  ],
  "extensions": ["scripts/changeset-audience.mjs"]
}
```

| `type`       | Edits                                                                                                                                          | Options                                           |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `json`       | The top-level `"version"` string, without reformatting the file.                                                                               |                                                   |
| `toml`       | The first `version = "..."` line of a section. A section without a literal version (`version.workspace = true`) is left alone.                 | `section` (default `package`)                     |
| `cargo-lock` | The version of every package built from this repository (the entries without a `source`).                                                      |                                                   |
| `roadmap`    | Renames a heading to the release: `## Done in v0.6` for 0.6.0, `## Done in v0.6.1` for a patch release. Unchanged when the heading is missing. | `heading` (default `## Done in the next release`) |

`path` is relative to the project folder. A missing file fails the command unless it is marked
`"optional": true` (for example the Cargo files of a plugin that has no Rust code).

## Extensions

An extension adds what one project needs without changing the tool: header keys of its own, and
parts of the notes after the main one. It is a JavaScript module in the repository, listed in
`extensions` of `.changeset/config.json` (paths relative to the project folder), whose default
export has any of these hooks:

| Hook                      | What it does                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attributes`              | Header keys besides `bump` and `type`: `{ key: { parse(text), format?(value), description? } }`. `parse` turns the header text into a value or throws an `Error` that says what is wrong (`check` reports it with the file name). `format` writes a value back for `add` and `status`. A key that is missing from a changeset is not parsed. |
| `parts`                   | `[{ id, heading }]`: parts of the notes after the main one, in this order. Each has the same type sections one heading level down; a part without changes is left out.                                                                                                                                                                       |
| `part(changeset)`         | The `id` of the part a changeset goes to, or `undefined` for the main part.                                                                                                                                                                                                                                                                  |
| `bullet(text, changeset)` | The bullet's text, for example with a tag in front. The pull requests and authors are appended after it.                                                                                                                                                                                                                                     |

A changeset given to the hooks is `{ bump, type, attributes, body }`, with `attributes` holding
the parsed values of the keys it has. Several extensions are combined in the config's order: an
attribute or a part id may be defined only once, the first `part` answer that is not `undefined`
wins, and the `bullet` hooks run one after the other. Every command loads the extensions, so a
broken one fails `check`.

An example: changes for plugin authors, marked with `plugins: [store, theme]`, in a part of their
own and tagged `[Store, Theme]`:

```js
// scripts/changeset-audience.mjs
import { defineAttribute, defineExtension } from "@questkeep/changeset";

const KINDS = { store: "Store", extension: "Extension", theme: "Theme" };

const plugins = defineAttribute({
  description: "<store,extension,theme>",
  /** @returns {(keyof typeof KINDS)[]} */
  parse(text) {
    const items = text
      .replace(/^\[(.*)\]$/, "$1")
      .split(",")
      .map((s) => s.trim());
    const unknown = items.find((item) => !Object.hasOwn(KINDS, item));
    if (unknown !== undefined) throw new Error(`unknown plugin kind '${unknown}'`);
    return /** @type {(keyof typeof KINDS)[]} */ (items);
  },
  format: (kinds) => `[${kinds.join(", ")}]`,
});

export default defineExtension({
  attributes: { plugins },
  parts: [{ id: "plugins", heading: "🧩 For plugin authors" }],
  part: (changeset) => (changeset.attributes.plugins ? "plugins" : undefined),
  bullet: (text, changeset) => {
    const kinds = changeset.attributes.plugins;
    return kinds ? `[${kinds.map((k) => KINDS[k]).join(", ")}] ${text}` : text;
  },
});
```

### Types

The package ships TypeScript declarations (`types/`), so an extension can be checked, in a
`.ts` file or a `.mjs` file with `// @ts-check`. `defineAttribute` and `defineExtension` only
return what they get: they let TypeScript carry the type each `parse` returns into `format` and
into `changeset.attributes` of the hooks (a key a file does not have is `undefined`). Without
them, annotate the export with `ChangesetExtension<{ plugins: string[] }>`.

`pnpm changeset add minor feat "Plugins can …" --plugins store` then writes `plugins: [store]`.
Extensions run with the tool's rights, like any other script of the repository.

## A release workflow

```yaml
permissions:
  contents: write # the release commit and tag
  pull-requests: read # the pull requests in the notes
# ...
- uses: actions/checkout@v7
  with:
    fetch-depth: 0 # the commits of the changesets
- run: pnpm exec questkeep-changeset plan --out-dir "$RUNNER_TEMP/release" --github-output
  id: plan
  env:
    GITHUB_TOKEN: ${{ github.token }}
# ... build with the new version written in:
- run: pnpm exec questkeep-changeset version --write "${{ steps.plan.outputs.version }}"
# ... then commit the version and the deleted changesets, and tag v<version>:
- run: pnpm exec questkeep-changeset consume --list "$RUNNER_TEMP/release/consumed.txt"
```

## Library

The pure helpers are exported for a project's own release scripts:

```js
import { parseSemver, renderNotes, firstNote } from "@questkeep/changeset";
```

They include `parseSemver`, `formatSemver`, `compareSemver`, `bumpVersion`, `nextVersion`,
`currentVersionFromTags`, `parseChangeset`, `changesetHeader`, `CHANGE_TYPES`, `defineAttribute`,
`defineExtension`, `combineExtensions`,
`noteEntries`, `renderNotes`, `firstNote`, `changesetFileName`, `isChangesetFileName`, the provenance
helpers (`parseGitLog`, `githubRepoFromRemote`, `commitsQuery`, `parseCommitsResponse`,
`provenanceOf`), the file editors (`setJsonVersion`, `setTomlVersion`,
`setCargoLockVersions`, `localCargoPackages`, `releaseRoadmap`), `parseConfig` and `applyVersion`.

## Development

The package is plain JavaScript, so nothing is built. Every file starts with `// @ts-check` and
carries JSDoc types, which TypeScript checks. `pnpm types` writes the declarations in `types/` from
them (`pnpm check` does too); they are committed, and CI fails when they are out of date.
`test/types/consumer.ts` checks that they type an extension as a project writes one.

```sh
mise install          # Node and pnpm as pinned in mise.toml
pnpm install
pnpm check            # oxfmt --check, oxlint, types/ from the JSDoc, tsc --noEmit, tests, changeset names
pnpm format           # format with oxfmt
```

## Releasing this package

It uses itself: add a changeset with `pnpm changeset add …`, then run the **Release** workflow.
It writes the version into `package.json`, tags `vX.Y.Z`, publishes to npm with provenance
(trusted publishing, no token) and creates the GitHub release.

## License

MIT
