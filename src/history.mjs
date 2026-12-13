// @ts-check
// Finds where each pending changeset came from: the commits that added or changed it (git, with
// renames followed) and, with a GitHub token, their pull requests and authors' logins (one GraphQL
// call per 50 commits). The parsing and formatting are the pure helpers in lib.mjs.
import { execFileSync } from "node:child_process";
import {
  GIT_LOG_FORMAT,
  commitsChangingText,
  commitsQuery,
  githubRepoFromRemote,
  parseCommitsResponse,
  parseGitLog,
  provenanceOf,
} from "./lib.mjs";

/** @typedef {import("./lib.mjs").Provenance} Provenance */
/** @typedef {import("./lib.mjs").CommitInfo} CommitInfo */

/** Commits per GraphQL request. */
const BATCH = 50;

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * `owner/name` of the GitHub repository: `GITHUB_REPOSITORY` in Actions, else the `origin` remote.
 * `null` when it is not on GitHub.
 * @param {string} cwd
 * @param {NodeJS.ProcessEnv} env
 */
function githubRepository(cwd, env) {
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY;
  try {
    return githubRepoFromRemote(git(cwd, ["remote", "get-url", "origin"]));
  } catch {
    // No `origin` remote: not linked to GitHub.
    return null;
  }
}

/**
 * @param {readonly string[]} shas
 * @param {string} repository `owner/name`
 * @param {string} token
 * @param {NodeJS.ProcessEnv} env
 * @returns {Promise<Map<string, CommitInfo>>}
 */
async function lookUpCommits(shas, repository, token, env) {
  const [owner, name] = repository.split("/");
  const url = env.GITHUB_GRAPHQL_URL || "https://api.github.com/graphql";
  /** @type {string[][]} */
  const batches = [];
  for (let i = 0; i < shas.length; i += BATCH) batches.push(shas.slice(i, i + BATCH));
  const answers = await Promise.all(
    batches.map(async (batch) => {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `bearer ${token}`,
          "content-type": "application/json",
          "user-agent": "questkeep-changeset",
        },
        body: JSON.stringify({ query: commitsQuery(batch), variables: { owner, name } }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub answered ${response.status} ${response.statusText} at ${url}`);
      }
      return parseCommitsResponse(await response.json(), batch);
    }),
  );
  return new Map(answers.flatMap((answer) => Array.from(answer)));
}

/**
 * The provenance of each changeset file in `changesetDir`, keyed by file name. A file no commit
 * touched yet (not committed) gets none. Fails on a shallow clone, which would hide commits.
 * @param {string} changesetDir
 * @param {readonly string[]} files
 * @param {{ env?: NodeJS.ProcessEnv, warn?: (message: string) => void }} [options]
 * @returns {Promise<Map<string, Provenance>>}
 */
export async function changesetProvenance(changesetDir, files, options = {}) {
  const env = options.env ?? process.env;
  const warn = options.warn ?? ((message) => console.error(`warning: ${message}`));
  /** @type {Map<string, Provenance>} */
  const result = new Map();
  if (files.length === 0) return result;
  try {
    git(changesetDir, ["rev-parse", "--git-dir"]);
  } catch {
    warn("not a git repository: the release notes name no commits or authors");
    return result;
  }
  if (git(changesetDir, ["rev-parse", "--is-shallow-repository"]).trim() === "true") {
    throw new Error(
      "this is a shallow clone, so the commits of the changesets are missing; fetch the full history (actions/checkout with fetch-depth: 0)",
    );
  }
  /** @type {Map<string, { sha: string, name: string }[]>} */
  const commitsByFile = new Map();
  for (const file of files) {
    const log = git(changesetDir, [
      "log",
      "--follow",
      "--no-merges",
      "--name-status",
      `--format=${GIT_LOG_FORMAT}`,
      "--",
      file,
    ]);
    const commits = parseGitLog(log);
    // The file as each commit left it, to leave out commits that changed only its header.
    const texts = commits.map((c) => {
      if (!c.path) return null;
      try {
        return git(changesetDir, ["show", `${c.sha}:${c.path}`]);
      } catch {
        // Not readable at that commit (an odd path): the commit counts.
        return null;
      }
    });
    commitsByFile.set(file, commitsChangingText(commits, texts));
  }
  const repository = githubRepository(changesetDir, env);
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  /** @type {Map<string, CommitInfo>} */
  let info = new Map();
  if (repository && token) {
    const shas = [...new Set([...commitsByFile.values()].flat().map((c) => c.sha))];
    info = await lookUpCommits(shas, repository, token, env);
  } else if (repository) {
    warn(
      "no GITHUB_TOKEN or GH_TOKEN: the release notes name commits instead of pull requests and git names instead of GitHub logins",
    );
  }
  const server = (env.GITHUB_SERVER_URL || "https://github.com").replace(/\/+$/, "");
  const commitUrl = repository ? `${server}/${repository}/commit/` : null;
  for (const [file, commits] of commitsByFile) {
    if (commits.length > 0) result.set(file, provenanceOf(commits, info, commitUrl));
  }
  return result;
}
