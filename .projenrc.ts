import { DependencyType, JsonFile, ReleasableCommits, awscdk, github, javascript } from 'projen';

// The oldest aws-cdk-lib the library supports: the first release with the Lambda Web Functions L1 constructs. It's the peer
// dependency floor and the exact version the library is built and tested against (projen's upgrades leave it alone), so it
// moves only by hand, when the library needs something a newer release adds. The weekly cdk-latest workflow (below) builds
// and tests against the newest release, so consumers on it are covered too.
const CDK_VERSION = '2.273.0';
// aws-cdk-lib 2.273.0 accepts constructs 10.5.0, but cdk-nag 3 (which the tests and many consumers use) needs 10.5.1.
const CONSTRUCTS_VERSION = '10.5.1';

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
  constructsVersion: CONSTRUCTS_VERSION,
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
  // Both workflows are patched below to commit through the API rather than with git in the runner.
  githubOptions: {
    // Merging goes through GitHub auto-merge and the protect-main ruleset; the Mergify app isn't installed.
    mergify: false,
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
  depsUpgradeOptions: { cooldown: 3 },
  releaseToNpm: true,
  npmTrustedPublishing: true,
  // The publib version that publishes to npm (projen's name for it is historical). The publish job runs with the trusted
  // publisher's OIDC token, so it's pinned instead of projen's default `latest`. Bump by hand, after the same cooldown.
  jsiiReleaseVersion: '0.3.16',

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
    // Claude Code: personal permission overrides and the worktrees the desktop app creates.
    '.claude/settings.local.json', '.claude/worktrees/',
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
  // Claude Code project setup (instructions, agents, skills, hooks): for working on the library, not for consumers.
  '/CLAUDE.md', '/.claude/', '/.worktreeinclude',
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

const gh = project.github!;

// Third-party actions pinned to the commit their tag pointed to (projen already pins checkout and the artifact actions):
// a moved or compromised tag can't change what runs in jobs that hold the projen app's private key or publish to npm.
// Bump by hand: resolve the new tag with `git ls-remote --tags https://github.com/<owner>/<repo> '<tag>^{}'`.
gh.actions.set('actions/setup-node', 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1'); // v7.1.0
gh.actions.set('actions/create-github-app-token', 'actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc'); // v3.4.0
gh.actions.set('peter-evans/create-pull-request', 'peter-evans/create-pull-request@3ffccacd46053766916f087ce41d627c0b8cf2d1'); // v8.1.3
gh.actions.set('amannn/action-semantic-pull-request', 'amannn/action-semantic-pull-request@66e72920af32222769c386d81f89656ebcb6d6d5'); // v6.1.4

// Weekly: build and test against the newest aws-cdk-lib and integ-tests-alpha, without changing what's pinned, so a CDK
// release that breaks the constructs, their README examples or what they synthesize shows up as a failed run.
const cdkLatest = gh.addWorkflow('cdk-latest');
cdkLatest.on({ workflowDispatch: {}, schedule: [{ cron: '0 6 * * 1' }] });
cdkLatest.addJobs({
  build: {
    name: 'Build and test against the latest AWS CDK',
    runsOn: ['ubuntu-latest'],
    permissions: { contents: github.workflows.JobPermission.READ },
    steps: [
      github.WorkflowSteps.checkout(),
      ...project.renderWorkflowSetup({ mutable: false }),
      { name: 'Install the latest AWS CDK', run: 'npm install --no-save aws-cdk-lib@latest @aws-cdk/integ-tests-alpha@latest' },
      // (Not npm ls, which fails on versions that differ from the pinned ones.)
      {
        name: 'Installed versions',
        run: 'for p in aws-cdk-lib @aws-cdk/integ-tests-alpha constructs; do echo "$p $(jq -r .version "node_modules/$p/package.json")"; done',
      },
      // awslint is skipped: it's released with, and pinned to, the oldest supported aws-cdk-lib.
      ...[project.preCompileTask, project.compileTask, rosetta, project.testTask].map((task) => ({
        name: task.name,
        run: project.runTaskCommand(task),
      })),
    ],
  },
});

// The daily upgrade pull requests, as the projen GitHub App opens them:
// - main requires signed commits (ruleset protect-main), so the upgrade is committed through the GitHub API, which signs
//   it as the app, instead of with git in the runner (projen has no option for create-pull-request's sign-commits);
// - GitHub's auto-merge is turned on as soon as the pull request exists, so it merges (squashed) once the checks that
//   protect-main requires have passed, and stays open for a human when they fail. Without required checks it would merge
//   at once, so this relies on the ruleset requiring the build. (Done here rather than in a pull_request_target workflow,
//   which GitHub blocks in public repositories.)
{
  const workflow = gh.tryFindWorkflow('upgrade-main');
  const job = workflow?.getJob('pr') as github.workflows.Job | undefined;
  const createPr = job?.steps.find((step) => step.name === 'Create Pull Request');
  if (!workflow || !job || !createPr?.id) throw new Error('upgrade-main: "Create Pull Request" step not found');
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

// Self-mutation (a pull request build that changed generated files, such as API.md after a jsii-docgen upgrade) pushes
// the change back to the pull request's branch. projen commits it with git in the runner, unsigned, and protect-main then
// blocks the pull request, auto-merge included. So the commit goes through the GitHub API (createCommitOnBranch), which
// signs it as the app. expectedHeadOid does what --force-with-lease did: the commit fails if the branch moved. The API
// can't change file modes, which generated files don't need. The headline must stay "chore: self mutation": the check
// job skips builds of such commits, which is what keeps self-mutation from looping.
{
  const workflow = gh.tryFindWorkflow('self-mutation');
  const job = workflow?.getJob('self-mutation') as github.workflows.Job | undefined;
  const push = job?.steps.find((step) => step.name === 'Push changes');
  if (!workflow || !job || !push) throw new Error('self-mutation: "Push changes" step not found');
  workflow.updateJob('self-mutation', {
    ...job,
    steps: job.steps
      .filter((step) => step.name !== 'Set git identity')
      .map((step) => (step !== push ? step : {
        ...step,
        env: { ...step.env, GH_TOKEN: gh.projenCredentials.tokenRef },
        run: [
          'git add -A',
          '{',
          '  git diff --cached --no-renames --name-only -z --diff-filter=d | while IFS= read -r -d \'\' file; do',
          '    jq -n --arg path "$file" --rawfile contents <(base64 < "$file" | tr -d \'\\n\') \'{additions: [{path: $path, contents: $contents}]}\'',
          '  done',
          '  git diff --cached --no-renames --name-only -z --diff-filter=D | while IFS= read -r -d \'\' file; do',
          '    jq -n --arg path "$file" \'{deletions: [{path: $path}]}\'',
          '  done',
          '} | jq -s --arg repo "$GITHUB_REPOSITORY" --arg branch "$HEAD_BRANCH" --arg head "$HEAD_SHA" \'{',
          '  query: "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { url } } }",',
          '  variables: {input: {',
          '    branch: {repositoryNameWithOwner: $repo, branchName: $branch},',
          '    expectedHeadOid: $head,',
          '    message: {headline: "chore: self mutation"},',
          '    fileChanges: {additions: [.[].additions[]?], deletions: [.[].deletions[]?]}',
          '  }}',
          '}\' > "$RUNNER_TEMP/commit.json"',
          'gh api graphql --input "$RUNNER_TEMP/commit.json" --jq .data.createCommitOnBranch.commit.url',
        ].join('\n'),
      })),
  });
}

project.synth();
