// PreToolUse hook for the custom-resource-tester agent: it may edit only test/handlers/.
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const file = input.tool_input?.file_path;
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');

if (!rel.startsWith('test/handlers/')) {
  console.error(`custom-resource-tester may only edit test/handlers/ (tried ${rel}). Report bugs instead of fixing them.`);
  process.exit(2);
}
