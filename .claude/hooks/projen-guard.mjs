// PreToolUse hook: blocks edits to files projen generates, which `npx projen` rewrites.
// The list comes from .projen/files.json at run time, so it stays right as projen adds files.
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const file = input.tool_input?.file_path;
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
if (rel.startsWith('..')) process.exit(0);

let projenFiles = [];
try {
  projenFiles = JSON.parse(readFileSync(path.join(root, '.projen', 'files.json'), 'utf8')).files ?? [];
} catch {
  // No projen file list (unusual checkout): fall back to the fixed list below.
}

const generated =
  projenFiles.includes(rel) || rel === 'package.json' || rel === 'API.md' || rel.startsWith('assets/');

if (generated) {
  console.error(
    `${rel} is generated (projen, jsii-docgen or the handler bundle). ` +
      'Change .projenrc.ts, src/ or handlers/ and run `npx projen` or `npx projen build` instead.',
  );
  process.exit(2);
}
