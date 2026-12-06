# cdk-lambda-web-function

AWS CDK L2 constructs for AWS Lambda Web Functions (`@ashishpandeyone/cdk-lambda-web-function`): a jsii library built with projen, published to npm for TypeScript and JavaScript. The public API is modelled on `aws-cdk-lib/aws-lambda`. When adding API, start from how `lambda.Function` names and shapes the equivalent.

## Commands

- `npm ci`: first, in any fresh checkout or worktree.
- `npx jest test/<file>.test.ts`: one test file. The whole suite takes about 10 seconds.
- `npx projen build`: the gate. Bundles the handlers, compiles with jsii, generates `API.md`, runs awslint, type-checks the README examples (jsii-rosetta, strict), then Jest, eslint (with `--fix`) and integ. Afterwards `git status` must show only changes you meant to make: CI fails a build that changes files.
- `npx projen e2e [A B …]`: deploys, verifies and destroys real stacks in ap-south-1, us-east-1 and eu-west-1. It costs money and needs AWS credentials (`AWS_PROFILE` in `mise.local.toml`), so run it only when the user approves. Scenarios are listed near the end of `test/e2e/run.ts`.

## Layout

- `src/`: the public constructs (jsii compiles only this). `src/private/`: internal constructs, not exported.
- `handlers/`: custom resource handlers, bundled by esbuild into `assets/` at build time. `src/private/provider-protocol.ts` is the contract both sides import. See `handlers/CLAUDE.md`.
- `test/`: Jest unit and snapshot tests. `test/handlers/` mocks the AWS SDK with aws-sdk-client-mock. `test/e2e/`: the live tests.
- Generated files, which a hook blocks you from editing: everything listed in `.projen/files.json`, plus `package.json`, `API.md` and `assets/`. Change `.projenrc.ts` and run `npx projen` instead.

## Rules

- Snapshots pin CloudFormation logical IDs. A snapshot diff means consumers' resources are replaced when they upgrade, and endpoint URLs can change. Never update a snapshot to make a test pass: stop and explain the diff to the user, who updates it deliberately (`npx projen test:update`).
- Every TypeScript example in `README.md` is compiled by jsii-rosetta (fixtures in `rosetta/`), so a README example that doesn't compile fails the build.
- awslint enforces the CDK construct conventions on the public API. Exemptions live in `.projenrc.ts` with a reason; don't add one to get past a failure you could fix.
- Validation errors are plain `Error`s whose message starts with the construct path (aws-cdk-lib's `ValidationError` is internal to aws-cdk-lib).
- The aws-cdk-lib floor is `CDK_VERSION` in `.projenrc.ts`. Don't use aws-cdk-lib APIs newer than it. It moves only by hand, through `/cdk-floor`; the weekly cdk-latest workflow covers the newest release.
- Generated physical names come from construct paths: moving or renaming a construct replaces the function and changes its URL.
- Commits and PR titles use Conventional Commits (`feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`). Only `feat` and `fix` publish a release, so choose the type by what consumers get. Pull requests are squash-merged, so the PR title becomes the release commit.
- Never publish (`npm publish`, `npx projen release`): CI releases with npm trusted publishing.
- GitHub Actions SHAs and the publib version (`jsiiReleaseVersion`) in `.projenrc.ts` are pinned on purpose and bumped by hand; never switch them back to tags or `@latest`.

## Design history and AWS behavior

`PLAN.md` (design of record) and `docs/research-log.md` (results of live test deploys) are local, git-ignored notes, so they may be missing. When they're present, read the relevant section before changing behavior they cover. The "Correctness rules" in `PLAN.md` record AWS behavior confirmed with live deploys: don't contradict them without a new live check.

Lambda Web Functions are new, and AWS documentation often doesn't settle how they behave. A claim about service behavior needs a live check (the `aws-verifier` agent, with the user's approval), not an inference.

## Workflow

- New features and backlog items: `/new-feature`. Raising the aws-cdk-lib floor: `/cdk-floor` (the user decides).
- Public API changes: have `api-reviewer` review them. Handler changes: run `custom-resource-tester` before review.
- Pull requests: `/ship`. What a watch must know is in `.claude/skills/steward/SKILL.md`.
