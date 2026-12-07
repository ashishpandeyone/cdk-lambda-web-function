---
name: cdk-latest-triage
description: After the weekly cdk-latest workflow, fixes or reports a failure against the newest aws-cdk-lib. Run by a scheduled task.
disable-model-invocation: true
---
In a cloud session, reach GitHub through REST with `gh api repos/ashishpandeyone/cdk-lambda-web-function/...`. `gh issue`, `gh pr` and other GraphQL-based subcommands are rejected by the session's GitHub proxy.

Find the newest run of the `cdk-latest` workflow: `gh api 'repos/ashishpandeyone/cdk-lambda-web-function/actions/workflows/cdk-latest.yml/runs?per_page=1'`. If its conclusion is `success`, end without output. If it's still running, wait a few minutes and check again, up to 20 minutes.

If the workflow isn't active (`gh api repos/ashishpandeyone/cdk-lambda-web-function/actions/workflows/cdk-latest.yml --jq .state` isn't `active`), or it has had no run in the last 8 days, don't end silently: open an issue with `gh api repos/ashishpandeyone/cdk-lambda-web-function/issues -f title='cdk-latest: workflow not running' -f body=@<file>`, giving the workflow's state and the date of its newest run. Skip this if an open issue with that title already exists.

If it failed:

1. **Get the cause.** List the run's jobs (`gh api repos/ashishpandeyone/cdk-lambda-web-function/actions/runs/<run_id>/jobs`), read the failed job's log (`gh api repos/ashishpandeyone/cdk-lambda-web-function/actions/jobs/<job_id>/logs`), then reproduce it locally: `npm ci`, `npm install --no-save aws-cdk-lib@latest @aws-cdk/integ-tests-alpha@latest`, then the workflow's steps (`npx projen pre-compile`, `npx projen compile`, `npx projen rosetta:extract`, `npx projen test`).
2. **Classify it.**
   - *Fixable without raising the floor and without changing what existing users synthesize* (a type change, a deprecation, a README example, a test helper): fix it on a branch `claude/cdk-latest-<version>` from `origin/main`. The fix must build both at the pinned floor (`npx projen build` after a clean `npm ci`) and against the latest release. Commit it as `fix: …`, push the branch, and open a pull request with `gh api repos/ashishpandeyone/cdk-lambda-web-function/pulls -f title='fix: …' -f head=claude/cdk-latest-<version> -f base=main -f body=@<file>`, with a body that links the failed run. Don't enable auto-merge: the user reviews it.
   - *Needs a floor raise, a public API change, or changes synthesized output* (a snapshot diff against the latest release means aws-cdk-lib changed what the library synthesizes): don't change code. Open an issue with `gh api repos/ashishpandeyone/cdk-lambda-web-function/issues -f title='cdk-latest: …' -f body=@<file>`, covering the failing run, the cause, the evidence, and the options (for example `/cdk-floor`).
3. **Never** update snapshots, raise `CDK_VERSION`, push to `main`, or deploy anything.
