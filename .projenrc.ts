import { readFileSync } from 'fs';
import { DependencyType, JsonFile, ReleasableCommits, awscdk, github, javascript } from 'projen';
import { COOLDOWN_DAYS } from './projenrc/upgrade-cdk';

// The peer dependency floors, and the exact versions the library is built and tested against. The weekly upgrade-cdk
// workflow moves them to the newest releases (projenrc/upgrade-cdk.ts); projen's daily upgrade leaves pinned versions alone.
const cdkVersions = JSON.parse(readFileSync('projenrc/cdk-versions.json', 'utf8')) as Record<'aws-cdk-lib' | 'constructs', string>;
const CDK_VERSION = cdkVersions['aws-cdk-lib'];


const project = new awscdk.AwsCdkConstructLibrary({
  name: '@ashishpandeyone/cdk-lambda-web-function',
  description: 'AWS CDK L2 constructs for AWS Lambda Web Functions, with an API modelled on aws-cdk-lib/aws-lambda.',
  keywords: ['awscdk', 'aws-cdk', 'cdk', 'cdk-construct', 'lambda', 'lambda-web', 'web-functions', 'serverless'],
  author: 'Ashishkumar Pandey',
  authorAddress: 'ashishpandeyone@gmail.com',
  repositoryUrl: 'https://github.com/ashishpandeyone/cdk-lambda-web-function.git',
  license: 'Apache-2.0',

  defaultReleaseBranch: 'main',
  packageManager: javascript.NodePackageManager.NPM,
  projenrcTs: true,

  cdkVersion: CDK_VERSION,
  constructsVersion: cdkVersions.constructs,
  jsiiVersion: '~6.0.0',

  // Toolchain: Node 24 locally via mise.toml and in CI; consumers need an active LTS.
  workflowNodeVersion: '24.x',
  minNodeVersion: '22.0.0',

  // Experimental until the API settles: 0.x releases, stability banner in the README.
  stability: 'experimental',
  majorVersion: 0,
  // Only feat/fix commits produce a release; docs/chore/test commits don't publish a new version.
  releasableCommits: ReleasableCommits.featuresAndFixes(),
  // projen's workflows (dependency upgrades, self-mutation) authenticate as a GitHub App (secrets PROJEN_APP_ID and
  // PROJEN_APP_PRIVATE_KEY): main requires signed commits, and GitHub signs API commits made with app tokens, not personal ones.
  githubOptions: {
    projenCredentials: github.GithubCredentials.fromApp({
      permissions: {
        contents: github.workflows.AppPermission.WRITE,
        pullRequests: github.workflows.AppPermission.WRITE,
        workflows: github.workflows.AppPermission.WRITE,
      },
    }),
    pullRequestLintOptions: {
      // GitHub blocks pull_request_target in public repositories (since 2026-12-02), and checking a title needs no secrets.
      trigger: github.PullRequestLintTrigger.PULL_REQUEST,
      // The Conventional Commits types this repository uses; only feat and fix publish a release (releasableCommits).
      semanticTitleOptions: { types: ['feat', 'fix', 'perf', 'refactor', 'docs', 'test', 'build', 'ci', 'chore', 'revert'] },
    },
  },
  // Daily: every dependency projen doesn't pin, to the newest minor/patch release (majors stay manual), then lockfile-only
  // fixes for vulnerable transitive dependencies (post-upgrade). Releases younger than the cooldown are skipped
  // (supply-chain attacks are usually caught and unpublished within days).
  depsUpgradeOptions: { cooldown: COOLDOWN_DAYS },
  releaseToNpm: true,
  npmTrustedPublishing: true,

  experimentalIntegRunner: true,
  // Snapshots pin logical IDs (a change replaces resources and URLs): never rewrite them silently.
  jestOptions: { updateSnapshot: javascript.UpdateSnapshot.NEVER },

  devDeps: [
    `awslint@${CDK_VERSION}-alpha.0`,
    'cdk-nag@^3',
    // Custom resource handler (bundled into assets/ at build time, never a runtime dependency).
    'esbuild@^0.28',
    '@aws-sdk/client-s3@^3',
    '@aws-sdk/client-cloudwatch-logs@^3',
    '@aws-sdk/client-lambda-web@^3.1151.0',
    // Progressive deployments (traffic shift handlers): alarm states and the stack's status (rollback detection).
    '@aws-sdk/client-cloudwatch@^3',
    '@aws-sdk/client-cloudformation@^3',
    '@types/aws-lambda',
    'aws-sdk-client-mock@^4',
    // Live end-to-end tests (test/e2e): deploy, call with SigV4/SigV4a, inspect every region.
    'tsx',
    '@smithy/signature-v4',
    '@smithy/signature-v4a',
    '@aws-crypto/sha256-js',
    '@aws-sdk/credential-providers',
    '@aws-sdk/client-sts',
    '@aws-sdk/client-kms',
    // NodejsWebFunction fixture: a CommonJS package that require()s Node built-ins (v7 is the last CommonJS major).
    'supports-color@^7',
  ],

  tsconfigDev: { include: ['../handlers/**/*.ts'] },
  eslintOptions: { dirs: ['src'], devdirs: ['test', 'handlers'] },

  gitignore: [
    'cdk.out', 'cdk.context.json', '.env', '.DS_Store', '/assets/', '.jsii.tabl.json',
    // Local planning notes and drafts (design history, research, future scope): never committed or published.
    '/PLAN.md', '/docs/',
    // Personal tool settings (AWS profile/region); mise.toml only pins tool versions.
    'mise.local.toml',
  ],
});

// The provider handler lives outside src/ (jsii only compiles the public library) and is
// bundled with its AWS SDK clients, since nodejs24.x doesn't include @aws-sdk/client-lambda-web.
const bundleHandlers = project.addTask('bundle:handlers', {
  description: 'Bundle the custom resource handlers into assets/',
  exec: 'esbuild handlers/web-function-provider/index.ts --bundle --platform=node --target=node24 --format=cjs --minify --outfile=assets/web-function-provider/index.js',
});
// The deployment provider's handlers (canary and linear deployments) run in their own Lambda functions behind the
// Provider framework, so they're bundled separately.
bundleHandlers.exec('esbuild handlers/web-function-deployment/index.ts --bundle --platform=node --target=node26 --format=cjs --minify --outfile=assets/web-function-deployment/index.js');
project.preCompileTask.spawn(bundleHandlers);
// Live end-to-end tests: deploy real stacks in ap-south-1 (+ us-east-1, eu-west-1), verify, destroy.
// Needs AWS credentials (e.g. AWS_PROFILE in a git-ignored mise.local.toml); not part of `build`.
project.addTask('e2e', {
  description: 'Deploy, verify and destroy real Web Functions in three regions (needs AWS credentials)',
  steps: [{ spawn: 'bundle:handlers' }, { exec: 'tsx test/e2e/run.ts', receiveArgs: true }],
});

// eslint's project service uses the nearest tsconfig, so handlers/ needs its own.
new JsonFile(project, 'handlers/tsconfig.json', {
  obj: { extends: '../test/tsconfig.json', include: ['**/*.ts', '../src/private/provider-protocol.ts'] },
});
project.npmignore?.exclude(
  '/handlers/', '/PLAN.md', '/docs/', '/rosetta/',
  // Local tool settings and CDK output (e.g. from e2e runs) must never ship.
  'mise.toml', 'mise.local.toml', 'cdk.out', 'cdk.context.json',
);
project.npmignore?.include('/assets/');

// Lint the public API against the CDK construct design rules.
// Rules that only make sense inside the aws-cdk repo are excluded in package.json "awslint".
const awslint = project.addTask('awslint', {
  description: 'Lint the jsii assembly against the CDK construct design rules',
  exec: 'awslint',
});

// Compile every TypeScript example in the README so documentation can't drift from the API.
const rosetta = project.addTask('rosetta:extract', {
  description: 'Type-check README examples with jsii-rosetta',
  exec: 'jsii-rosetta extract --strict',
});

project.postCompileTask.spawn(awslint);
project.postCompileTask.spawn(rosetta);

project.package.addField('awslint', {
  exclude: [
    // Endpoints are created only through WebFunction (constructor, addEndpoint), which owns their log groups in every region.
    'construct-ctor:@ashishpandeyone/cdk-lambda-web-function.WebFunctionEndpoint',
    // Revisions are created by WebFunction (currentRevision) or referenced (fromRevisionAttributes), never constructed directly.
    'construct-ctor:@ashishpandeyone/cdk-lambda-web-function.WebFunctionRevision',
    // NodejsWebFunction extends WebFunction and implements IWebFunction through it.
    'resource-interface:@ashishpandeyone/cdk-lambda-web-function.NodejsWebFunction',
  ],
});

// integ-tests-alpha is released with every aws-cdk-lib and needs it as a peer (^same version): projen's `latest` breaks
// npm's dependency resolution as soon as a newer CDK ships, so it follows the pinned aws-cdk-lib like awslint.
project.deps.addDependency(`@aws-cdk/integ-tests-alpha@${CDK_VERSION}-alpha.0`, DependencyType.DEVENV);

// Patch-level fixes for vulnerable transitive dependencies (lockfile only, within the declared ranges). `--audit-level=none`
// keeps advisories without a fix from failing the upgrade; they still show in the step's output.
project.tasks.tryFind('post-upgrade')!.exec('npm audit fix --audit-level=none');

// Weekly: aws-cdk-lib and constructs to their newest releases, in a pull request of their own. A new CDK can change what
// the constructs synthesize (snapshots, cdk-nag findings), so it must never hold up the daily upgrade and its fixes.
const upgradeCdk = project.addTask('upgrade-cdk', {
  description: 'Upgrade aws-cdk-lib and constructs to their newest releases',
  // Not in CI mode: synthesis has to update package-lock.json (npm install), not verify it (npm ci).
  env: { CI: '0' },
  steps: [
    { exec: 'ts-node --project projenrc/tsconfig.json projenrc/upgrade-cdk.ts' },
    { exec: 'npx projen' },
  ],
});
const gh = project.github!;
const upgradeCdkWorkflow = gh.addWorkflow('upgrade-cdk-main');
upgradeCdkWorkflow.on({ workflowDispatch: {}, schedule: [{ cron: '0 6 * * 1' }] });
upgradeCdkWorkflow.addJobs({
  upgrade: {
    name: 'Upgrade',
    runsOn: ['ubuntu-latest'],
    permissions: { contents: github.workflows.JobPermission.READ },
    outputs: { patch_created: { stepId: 'create_patch', outputName: 'patch_created' } },
    steps: [
      github.WorkflowSteps.checkout({ with: { ref: 'main' } }),
      ...project.renderWorkflowSetup({ mutable: false }),
      { name: 'Upgrade AWS CDK', run: project.runTaskCommand(upgradeCdk) },
      ...github.WorkflowActions.uploadGitPatch({ stepId: 'create_patch', outputName: 'patch_created' }),
    ],
  },
  pr: github.WorkflowJobs.pullRequestFromPatch({
    patch: { jobId: 'upgrade', outputName: 'patch_created', ref: 'main' },
    workflowName: upgradeCdkWorkflow.name,
    credentials: gh.projenCredentials,
    runsOn: ['ubuntu-latest'],
    pullRequestTitle: 'chore(deps): upgrade AWS CDK',
    pullRequestDescription: 'Upgrades aws-cdk-lib and constructs (the peer dependency floors) to their newest releases.',
    signoff: true,
  }),
});

// The upgrade pull requests, as the projen GitHub App opens them:
// - main requires signed commits (ruleset protect-main), so the upgrade is committed through the GitHub API, which signs
//   it as the app, instead of with git in the runner (projen has no option for create-pull-request's sign-commits);
// - GitHub's auto-merge is turned on as soon as the pull request exists, so it merges (squashed) once the checks that
//   protect-main requires have passed, and stays open for a human when they fail. Without required checks it would merge
//   at once, so this relies on the ruleset requiring the build. (Done here rather than in a pull_request_target workflow,
//   which GitHub blocks in public repositories.)
for (const name of ['upgrade-main', 'upgrade-cdk-main']) {
  const workflow = gh.tryFindWorkflow(name);
  const job = workflow?.getJob('pr') as github.workflows.Job | undefined;
  const createPr = job?.steps.find((step) => step.name === 'Create Pull Request');
  if (!workflow || !job || !createPr?.id) throw new Error(`${name}: "Create Pull Request" step not found`);
  workflow.updateJob('pr', {
    ...job,
    steps: [
      ...job.steps.map((step) => (step === createPr ? { ...step, with: { ...step.with, 'sign-commits': true } } : step)),
      {
        name: 'Enable auto-merge',
        if: `steps.${createPr.id}.outputs.pull-request-number`,
        env: {
          GH_TOKEN: gh.projenCredentials.tokenRef,
          PR_NUMBER: `\${{ steps.${createPr.id}.outputs.pull-request-number }}`,
        },
        // A pull request that was only updated may have auto-merge on already.
        run: [
          'if [ -z "$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --json autoMergeRequest --jq \'.autoMergeRequest // empty\')" ]; then',
          '  gh pr merge "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --auto --squash',
          'fi',
        ].join('\n'),
      },
    ],
  });
}

project.synth();
