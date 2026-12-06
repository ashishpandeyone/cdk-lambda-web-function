---
name: cdk-latest-triage
description: After the weekly cdk-latest workflow, fixes or reports a failure against the newest aws-cdk-lib. Run by a scheduled task.
disable-model-invocation: true
---
Check the newest run of the `cdk-latest` workflow: `gh run list --workflow cdk-latest --limit 1`. If it passed, end without output.

If it failed:

1. **Get the cause:** `gh run view <id> --log-failed`. Then reproduce it locally: `npm ci`, `npm install --no-save aws-cdk-lib@latest @aws-cdk/integ-tests-alpha@latest`, then the workflow's steps (`npx projen pre-compile`, `npx projen compile`, `npx projen rosetta:extract`, `npx projen test`).
2. **Classify it.**
   - *Fixable without raising the floor and without changing what existing users synthesize* (a type change, a deprecation, a README example, a test helper): fix it on a branch `fix/cdk-latest-<version>` from `origin/main`. The fix must build both at the pinned floor (`npx projen build` after a clean `npm ci`) and against the latest release. Commit it as `fix: …` and open a pull request whose body links the failed run.
   - *Needs a floor raise, a public API change, or changes synthesized output* (a snapshot diff against the latest release means aws-cdk-lib changed what the library synthesizes): don't change code. Open an issue with the failing run, the cause, the evidence, and the options (for example `/cdk-floor`).
3. **Never** update snapshots, raise `CDK_VERSION`, or deploy anything.
