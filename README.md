# @questkeep/changeset

Changesets for [Questkeep](https://github.com/questkeep/questkeep) and its plugins. Every
user-visible change adds a small markdown file to `.changeset/`. When you release, the tool turns
the pending files into the next version and the release notes, writes the version into the project
files and deletes the files it released.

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

If you set pnpm's `minimumReleaseAge`, add `minimumReleaseAgeExclude: ["@questkeep/changeset"]`
to `pnpm-workspace.yaml` so a new release of the tool can be used right away.

## Changesets

```md
---
bump: minor # major | minor | patch
---

Add Epic, GOG and Xbox providers.
```

- `bump` is required. The release uses the highest bump of all pending files
  (major > minor > patch). Below 1.0 this is plain semver too: `major` on 0.x goes to 1.0.0.
- The body is the release-note text: one bullet in the notes. It may have more lines.
- The file name is `yyyyMMddHHmmss-<slug>.md` (UTC time, then a few lowercase words). It sets the
  order of the notes within each bump section. `add` creates it; `check` fails on other names.
- `.changeset/README.md` is ignored, so a project can explain its own rules there.

## Commands

The tool works on the project whose `.changeset/` folder is nearest above the current folder (else
the top folder of the git repository). The current version is the highest `vX.Y.Z` git tag, or
`0.0.0` without one.

| Command                                                  | What it does                                                                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add <major\|minor\|patch> "<summary>" [--slug <words>]` | Creates a changeset. `--slug` picks the words of the file name (default: the start of the summary).                                                                                                     |
| `status`                                                 | Current version, pending changesets, next version; warns about badly named files.                                                                                                                       |
| `check`                                                  | Fails on a malformed changeset, a file name without the timestamp, or a bad `config.json`. For quality gates and CI.                                                                                    |
| `dev-version`                                            | Prints the version the pending changesets will release, else the current one. For dev builds.                                                                                                           |
| `plan --out-dir <dir> [--github-output]`                 | For release workflows: writes `notes.md` and `consumed.txt` (the released files) to `<dir>` when there is a release. `--github-output` adds `has_release`, `current` and `version` to `$GITHUB_OUTPUT`. |
| `version --write <X.Y.Z>`                                | Writes the version into the files listed in `.changeset/config.json`.                                                                                                                                   |
| `notes --out <file>`                                     | Writes the release notes of the pending changesets.                                                                                                                                                     |
| `consume [--list <file>]`                                | Deletes the changesets named in the list (one per line, as `plan` writes it), or all pending ones. Changesets added after the plan stay.                                                                |

## `.changeset/config.json`

Lists the files that carry the version, for `version --write`:

```json
{
  "versionFiles": [
    { "path": "plugin.json", "type": "json" },
    { "path": "Cargo.toml", "type": "toml", "section": "workspace.package", "optional": true },
    { "path": "Cargo.lock", "type": "cargo-lock", "optional": true },
    { "path": "docs/ROADMAP.md", "type": "roadmap" }
  ]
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

## A release workflow

```yaml
- run: pnpm exec questkeep-changeset plan --out-dir "$RUNNER_TEMP/release" --github-output
  id: plan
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
`currentVersionFromTags`, `parseChangeset`, `renderNotes`, `firstNote`, `changesetFileName`,
`isChangesetFileName`, the file editors (`setJsonVersion`, `setTomlVersion`,
`setCargoLockVersions`, `localCargoPackages`, `releaseRoadmap`), `parseConfig` and `applyVersion`.

## Development

The package is plain JavaScript, so nothing is built. Every file starts with `// @ts-check` and
carries JSDoc types, which TypeScript checks.

```sh
mise install          # Node and pnpm as pinned in mise.toml
pnpm install
pnpm check            # oxfmt --check, oxlint, tsc --noEmit, tests, changeset names
pnpm format           # format with oxfmt
```

## Releasing this package

It uses itself: add a changeset with `pnpm changeset add …`, then run the **Release** workflow.
It writes the version into `package.json`, tags `vX.Y.Z`, publishes to npm with provenance
(trusted publishing, no token) and creates the GitHub release.

## License

MIT
