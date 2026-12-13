# Changesets

Every change that users of the package notice (a command, an option, the config, the exported
helpers, a fix) adds one file here; see the "Changesets" part of the main README. Create one with:

```sh
pnpm changeset add <major|minor|patch> <type> "Summary." --slug <words>
```

Write the text for people who use the tool in their project. A breaking change of a command, of
`config.json` or of an exported helper is `major`. Docs-only and CI-only changes need none.
