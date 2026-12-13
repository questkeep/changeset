// @ts-check
// The extension example of README.md, kept identical, so tsc checks it.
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
