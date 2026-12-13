export type Provenance = import("./lib.mjs").Provenance;
export type CommitInfo = import("./lib.mjs").CommitInfo;
/**
 * The provenance of each changeset file in `changesetDir`, keyed by file name. A file no commit
 * touched yet (not committed) gets none. Fails on a shallow clone, which would hide commits.
 * @param {string} changesetDir
 * @param {readonly string[]} files
 * @param {{ env?: NodeJS.ProcessEnv, warn?: (message: string) => void }} [options]
 * @returns {Promise<Map<string, Provenance>>}
 */
export declare function changesetProvenance(changesetDir: string, files: readonly string[], options?: {
    env?: NodeJS.ProcessEnv;
    warn?: (message: string) => void;
}): Promise<Map<string, Provenance>>;
