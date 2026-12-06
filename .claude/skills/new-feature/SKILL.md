---
name: new-feature
description: Takes a feature or backlog item for this library from idea to a pull request ready to ship, through research, live verification, API design, implementation, an e2e run and review. Use when the user asks to add a feature.
argument-hint: <feature, e.g. "OpenTelemetry tracing">
---
Build this feature: $ARGUMENTS

Work through the phases in order. At each **STOP**, give the user what they need to decide and wait for their answer.

## 1. Scope

Restate the feature in two or three sentences: what consumers get, and what's out of scope. If `PLAN.md` has a backlog entry or earlier notes for it, start from those.

## 2. Research (main checkout)

Read what settles the design: the AWS docs for the feature, the CloudFormation reference for the resources involved, the aws-cdk-lib L1 types at the floor version (`node_modules/aws-cdk-lib/aws-lambda/lib/lambda.generated.d.ts`, the `CfnWebFunction*` classes), and the related sections of `PLAN.md` and `docs/research-log.md`. Check whether the L1 has the properties the feature needs, or whether it needs `addPropertyOverride` until a later aws-cdk-lib release.

List the open questions the docs don't settle: create-only properties, multi-region behavior, IAM, update and rollback behavior, limits.

**STOP:** propose which questions need a live check and roughly what each would deploy. Nothing deploys until the user approves.

## 3. Verify

Run the `aws-verifier` agent once for each approved question. Each verified behavior that constrains the design becomes a correctness rule.

## 4. Design

Add a dated section to `PLAN.md`, in the style of the existing ones:

- the API sketch in TypeScript
- the resources it adds or changes, and any handler changes
- the correctness rules from verification
- **snapshot impact:** will existing users' logical IDs, physical names or URLs change? Say "none" only if you've checked.
- the test plan: unit tests, and the e2e scenario to add or extend

Run `api-reviewer` on the sketch and fold in what it finds.

**STOP:** the user approves the API. It's the part that's expensive to change once released.

## 5. Build

Unless this session is already in a worktree, create `feat/<short-name>` from `origin/main`, and run `npm ci` if `node_modules` is missing. Build in this order:

1. If handlers change: `src/private/provider-protocol.ts`, the handler, and its tests. Then run `custom-resource-tester` and fix the bugs it reports in the handler.
2. The constructs in `src/`, exported from `src/index.ts`, with jsdoc on every public member (`@default` where it applies).
3. Unit tests that assert the template (`Template.fromStack`, `hasResourceProperties`), not only snapshots.
4. A README section with a TypeScript example that compiles, and an "Upgrading" entry if existing users must change anything. Update the "Limitations" section if the feature lifts one.

You're done when `npx projen build` passes and `git status` shows only the changes you meant to make. No snapshot file may change unless the design said it would and the user approved it.

## 6. End to end

Add or extend a scenario in `test/e2e/run.ts` (scenarios are lettered; add new ones to the map near the end of the file).

**STOP:** ask the user to approve `npx projen e2e <letters>`: the new scenario, plus any existing ones the change could affect. Record the result in the feature's `PLAN.md` section. If it fails, fix the cause, then ask again.

## 7. Hand off

Run `api-reviewer` on the final diff. Commit with a Conventional Commit message: `feat: …`, or `feat!: …` with an upgrade note if existing users must change anything. Tell the user the branch is ready for `/ship`, and summarize what was verified live, what the e2e run covered and anything still open.
