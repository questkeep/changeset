// Compile-only check (tsc in `pnpm check`) that the published declarations type an extension the
// way a project writes one: imported by the package's name, as a user's script would.
import { defineAttribute, defineExtension, type ChangesetExtension } from "@questkeep/changeset";

const KINDS = { store: "Store", theme: "Theme" } as const;
type Kind = keyof typeof KINDS;

const plugins = defineAttribute({
  description: "<store,theme>",
  parse: (text): Kind[] => text.split(",").map((s) => s.trim() as Kind),
  format: (kinds) => `[${kinds.join(", ")}]`,
});

// @ts-expect-error: format gets what parse returns
defineAttribute({ parse: (text) => text.length, format: (n) => n.toUpperCase() });

export const inferred = defineExtension({
  attributes: { plugins, stars: defineAttribute({ parse: (text) => Number(text) }) },
  parts: [{ id: "plugins", heading: "For plugin authors" }],
  part: (changeset) => (changeset.attributes.plugins ? "plugins" : undefined),
  bullet: (text, changeset) => {
    const kinds = changeset.attributes.plugins;
    // A key the file does not have is missing, so the value may be undefined.
    // @ts-expect-error
    kinds.map((k) => KINDS[k]);
    // @ts-expect-error: a number, not a string
    changeset.attributes.stars?.toUpperCase();
    return kinds ? `[${kinds.map((k) => KINDS[k]).join(", ")}] ${text}` : text;
  },
});

/** Annotated instead of inferred. */
export const annotated: ChangesetExtension<{ area: string }> = {
  attributes: { area: { parse: (text) => text } },
  // @ts-expect-error: parse must return what the annotation says
  part: (changeset) => changeset.attributes.area?.length,
};
