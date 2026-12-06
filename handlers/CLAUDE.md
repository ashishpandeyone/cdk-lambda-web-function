# Custom resource handlers

`web-function-provider/` runs behind one `CustomResourceProvider` per stack and dispatches on `event.ResourceType` in `index.ts`. `web-function-deployment/` (canary and linear traffic shifts) runs in its own functions behind the Provider framework. esbuild bundles both into `assets/` (targets in `.projenrc.ts`), together with the AWS SDK clients they use, because the Lambda runtime doesn't include `@aws-sdk/client-lambda-web`.

These handlers run inside consumers' stacks, and a failing custom resource can leave a stack stuck in rollback for an hour. Hold every change to these rules:

- **Deletes are idempotent.** The resource may never have been created (a failed create, a rollback) or may already be gone; deleting it must succeed. A delete of an unknown resource type succeeds, because a rollback to an older handler version deletes types only a newer version created.
- **CloudFormation retries.** Create may find the resource already there (adopt it), and the same Update may run twice.
- **A changed `PhysicalResourceId` on Update** makes CloudFormation delete the old resource after the update succeeds. Change it only when you mean to replace.
- **Properties arrive as strings.** CloudFormation passes every scalar as a string (`"7"`, `"true"`, `"Infinite"`).
- **Shared provider IAM is stable and never references the resources that use the provider.** Referencing their attributes creates a dependency cycle. CloudFormation updates the provider role just before the handlers run, and reverts it before rollback deletes, while IAM takes seconds to minutes to propagate, so per-name grants fail with AccessDenied mid-update. Grant through `grantToProvider` with stable prefixes. A unit test checks the provider policy is identical before and after a region change.
- **Errors name the failing call and its HTTP status.** S3 returns 403 instead of 404 for a missing key without `s3:ListBucket`, which the SDK surfaces as `UnknownError`.
- **Upgrades:** an Update can carry `OldResourceProperties` written by an earlier library version, so handle property shapes the previous release produced.

Tests live in `test/handlers/`, use aws-sdk-client-mock, and build events with `test/handlers/events.ts`. Handler type changes go through `src/private/provider-protocol.ts`, which both sides import.
