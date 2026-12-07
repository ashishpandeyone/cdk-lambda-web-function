---
name: upstream-watch
description: Weekly read-only check for upstream changes to Lambda Web Functions (aws-cdk-lib L1s, CloudFormation, the service, the SDK) that the library should act on. Run by a scheduled task.
disable-model-invocation: true
---
Find upstream changes since the last check that matter to this library, and report them. This run is read-only: no code changes, no branches, no pull requests.

In a cloud session, reach GitHub through REST with `gh api repos/ashishpandeyone/cdk-lambda-web-function/...`. `gh issue` and `gh pr` use GraphQL, which the session's GitHub proxy rejects, and the proxy serves only this repository's API, so other repositories have to be read as public files or web pages.

**Last check:** the newest issue with the `upstream-watch` label (`gh api 'repos/ashishpandeyone/cdk-lambda-web-function/issues?labels=upstream-watch&state=all&per_page=1'`). With none, look back 30 days.

**Sources** (newest first, since the last check):

- aws-cdk-lib releases: `https://raw.githubusercontent.com/aws/aws-cdk/main/CHANGELOG.v2.md`, plus `npm view aws-cdk-lib time --json` for release dates. Look for changes to the `CfnWebFunction*` L1s or anything Web Function related in `aws-lambda`. Also go through every "BREAKING CHANGES" section since the last check and report each entry about `aws-lambda`, Web Functions or `NetworkConnector`, even for resources the library doesn't use yet (for example, 2.277.0 removed `ElasticIpConfiguration` from the `NetworkConnector` L1)
- the CloudFormation template reference for `AWS::Lambda::WebFunction`, `WebFunctionRevision`, `WebFunctionEndpoint` and `ResourcePolicy`, and the CloudFormation document history
- AWS What's New and the Lambda developer guide's document history for Web Functions
- `@aws-sdk/client-lambda-web` releases: new operations or fields. This check is mandatory. Compare `npm view @aws-sdk/client-lambda-web time --json` since the last check, and read the client's changelog at `https://raw.githubusercontent.com/aws/aws-sdk-js-v3/main/clients/client-lambda-web/CHANGELOG.md`. When it turns up nothing, the report says "SDK: checked, nothing new"

If a source can't be reached (a blocked host shows as a 403 or `ENOTFOUND`), say which in the report, so the environment's allowed domains can be extended. Don't treat that as "no changes".

**Compare against the library**, as committed: `addPropertyOverride` calls in `src/` (properties the L1 lacked), the README's "Limitations" section, `CDK_VERSION` in `.projenrc.ts`, and what `src/` already exposes.

**Regions:** the e2e suite deploys to ap-south-1, us-east-1 and eu-west-1 and passes, so a region list in launch coverage (a blog post, What's New) is not evidence that a region is unsupported. Flag a region as unsupported only on the strength of the AWS regional services list or the Lambda endpoints page, and never one the e2e suite uses.

**Report:** if nothing matters and every source was reachable, end without output. Otherwise create the label if it's missing (`gh api repos/ashishpandeyone/cdk-lambda-web-function/labels -f name=upstream-watch`; a 422 means it already exists), then open one issue with `gh api repos/ashishpandeyone/cdk-lambda-web-function/issues -f title='Upstream watch: <date>' -f body=@<file> -f 'labels[]=upstream-watch'`. For each finding give what changed (with a link), what it means for the library (a new property to expose, a workaround that can go, a limitation lifted, a floor raise needed) and a suggested next step (`/new-feature …`, `/cdk-floor …`, or nothing). Leave out items with no effect on the library.
