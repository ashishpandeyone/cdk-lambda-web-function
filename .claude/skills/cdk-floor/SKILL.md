---
name: cdk-floor
description: Raises the aws-cdk-lib peer-dependency floor (CDK_VERSION in .projenrc.ts) when the library needs a newer aws-cdk-lib.
disable-model-invocation: true
argument-hint: <reason or target version>
---
Raise the aws-cdk-lib floor. Reason or target: $ARGUMENTS

Raising the floor forces every consumer to upgrade aws-cdk-lib before they can take the next release. The floor moves only by hand, and only when the library needs something a newer release adds (#21 stopped automated weekly raises). If the reason doesn't call for that, say so and stop.

1. **Find the lowest version that has what's needed** from the aws-cdk-lib release notes or by checking the L1 in each candidate release. Don't jump to the latest release.
2. **Edit `.projenrc.ts`:** set `CDK_VERSION`, then check that `CONSTRUCTS_VERSION` still satisfies the `constructs` range of both that aws-cdk-lib and cdk-nag 3. `awslint` and `@aws-cdk/integ-tests-alpha` follow `${CDK_VERSION}-alpha.0` on their own.
3. **Regenerate and build:** `npx projen`, then `npx projen build`.
4. **Explain every snapshot diff.** A newer aws-cdk-lib can change what the library synthesizes (provider runtimes, asset hashes, defaults). Each diff is a change consumers will deploy. List them for the user and don't update snapshots without their approval.
5. **Remove workarounds the new floor makes unnecessary**, such as an `addPropertyOverride` for a property the L1 now has. Check that the synthesized template is unchanged.
6. **Update the README** "Installation" section (it names the minimum aws-cdk-lib version).
7. **Commit:** ask the user whether this is `feat!:` (consumers on older aws-cdk-lib can no longer install the release, so 0.x goes to the next minor) or part of the feature that needs it. Then the branch is ready for `/ship`.
