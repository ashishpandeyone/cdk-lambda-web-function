---
name: upstream-watch
description: Weekly read-only check for upstream changes to Lambda Web Functions (aws-cdk-lib L1s, CloudFormation, the service, the SDK) that the library should act on. Run by a scheduled task.
disable-model-invocation: true
---
Find upstream changes since the last check that matter to this library, and report them. This run is read-only: no code changes, no branches, no pull requests.

**Last check:** the newest GitHub issue with the `upstream-watch` label (`gh issue list --label upstream-watch --state all --limit 1`). With none, look back 30 days.

**Sources** (newest first, since the last check):

- aws-cdk-lib releases (github.com/aws/aws-cdk/releases): changes to the `CfnWebFunction*` L1s or to anything Web Function related in `aws-lambda`
- the CloudFormation template reference for `AWS::Lambda::WebFunction`, `WebFunctionRevision`, `WebFunctionEndpoint` and `ResourcePolicy`, and the CloudFormation document history
- AWS What's New and the Lambda developer guide's document history for Web Functions
- `@aws-sdk/client-lambda-web` releases: new operations or fields

**Compare against the library**, as committed: `addPropertyOverride` calls in `src/` (properties the L1 lacked), the README's "Limitations" section, `CDK_VERSION` in `.projenrc.ts`, and what `src/` already exposes.

**Report:** if nothing matters, end without output. Otherwise open one issue titled `Upstream watch: <date>`, labeled `upstream-watch`. For each finding give what changed (with a link), what it means for the library (a new property to expose, a workaround that can go, a limitation lifted, a floor raise needed) and a suggested next step (`/new-feature …`, `/cdk-floor …`, or nothing). Leave out items with no effect on the library.
