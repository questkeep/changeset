---
bump: major
type: breaking
---

Changesets need a `type` (breaking, security, feat, improve, perf, fix), and `add` takes it after the bump: `add <bump> <type> "<summary>"`. The notes are grouped by type instead of by bump, and each change names its pull requests (or commits) and authors; for pull requests and GitHub logins the release needs `GITHUB_TOKEN` or `GH_TOKEN`, and the full git history. Unknown header keys are refused.
