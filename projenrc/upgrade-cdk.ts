// Moves projenrc/cdk-versions.json to the newest aws-cdk-lib and constructs releases (run by the upgrade-cdk task).
//
// projen pins aws-cdk-lib and constructs (they are the peer dependency floors, and the library is built and tested
// against exactly those versions), so its upgrade task never moves them. This picks the newest stable release of the
// same major that is at least COOLDOWN_DAYS old, and for aws-cdk-lib only one whose matching alpha packages
// (awslint, @aws-cdk/integ-tests-alpha) have been published too. It never downgrades.
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

/** Same supply-chain cooldown as the daily dependency upgrade (depsUpgradeOptions.cooldown in .projenrc.ts). */
export const COOLDOWN_DAYS = 3;
const VERSIONS_FILE = join(__dirname, 'cdk-versions.json');
/** Released in lockstep with aws-cdk-lib as `<version>-alpha.0`, and pinned to it in .projenrc.ts. */
const CDK_ALPHA_PACKAGES = ['awslint', '@aws-cdk/integ-tests-alpha'];

type Version = [number, number, number];

function parse(version: string): Version | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function npmView(pkg: string, field: string): unknown {
  return JSON.parse(execFileSync('npm', ['view', pkg, field, '--json'], { encoding: 'utf8' }));
}

/** The newest stable release with the current major, published before the cutoff, that `accept` allows; never older than current. */
export function newest(current: string, published: Record<string, string>, cutoff: Date, accept: (v: string) => boolean = () => true): string {
  const floor = parse(current);
  if (!floor) throw new Error(`not a stable version: ${current}`);
  let best = floor;
  for (const [version, time] of Object.entries(published)) {
    const parsed = parse(version);
    if (!parsed || parsed[0] !== floor[0] || new Date(time) > cutoff || compare(parsed, best) <= 0 || !accept(version)) continue;
    best = parsed;
  }
  return best.join('.');
}

function main() {
  const versions = JSON.parse(readFileSync(VERSIONS_FILE, 'utf8')) as Record<'aws-cdk-lib' | 'constructs', string>;
  const cutoff = new Date(Date.now() - COOLDOWN_DAYS * 24 * 60 * 60 * 1000);

  const alphas = CDK_ALPHA_PACKAGES.map((pkg) => new Set(npmView(pkg, 'versions') as string[]));
  const next = {
    'aws-cdk-lib': newest(versions['aws-cdk-lib'], npmView('aws-cdk-lib', 'time') as Record<string, string>, cutoff,
      (v) => alphas.every((published) => published.has(`${v}-alpha.0`))),
    'constructs': newest(versions.constructs, npmView('constructs', 'time') as Record<string, string>, cutoff),
  };

  for (const [pkg, version] of Object.entries(next)) {
    const before = versions[pkg as keyof typeof versions];
    console.log(before === version ? `${pkg} ${before} is the newest release` : `${pkg} ${before} -> ${version}`);
  }
  writeFileSync(VERSIONS_FILE, `${JSON.stringify(next, undefined, 2)}\n`);
}

if (require.main === module) main();
