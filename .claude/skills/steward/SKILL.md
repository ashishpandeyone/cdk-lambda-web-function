---
name: steward
description: How to look after pull requests in this repository during a /ship or /steward watch.
---
How to look after pull requests in `cdk-lambda-web-function`.

**Checks that matter:** `build` runs `npx projen build` and then fails if the build changed any file (self-mutation). `pull-request-lint` checks that the PR title is a Conventional Commit (`feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`). Pull requests are squash-merged, so the title becomes the release commit, and only `feat` and `fix` release. If the change's scope shifts, keep the title accurate.

**Reproduce failures locally** with `npm ci` and `npx projen build`. If CI reports files changed during the build, run the build and look at what it changed. Commit generated output that follows from the change, such as `API.md` or eslint `--fix` results. Never commit a changed snapshot.

**Never, during a watch:**

- update Jest snapshots (they pin logical IDs, so a changed snapshot means consumers' resources get replaced; leave it to the user)
- edit files that projen generates (change `.projenrc.ts` and run `npx projen` instead)
- change `CDK_VERSION`, the release workflow or the npm publishing setup
- run `npx projen e2e` or deploy anything (it needs the user's AWS credentials and costs money). If a change needs a live run, say so in a PR comment.

**Review comments:** apply suggestions that keep the API consistent with `aws-cdk-lib/aws-lambda` and the rules in `CLAUDE.md`. If a suggestion would break that, or would change what existing users synthesize, reply with the reason and leave the thread open for the user.

**Dependency upgrade PRs** (from the projen GitHub App) merge on their own once the build passes. When one fails, fix it on the same branch with a `fix:` or `build:` commit, depending on whether consumers are affected.
