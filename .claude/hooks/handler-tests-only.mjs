// PreToolUse hook for the custom-resource-tester agent: it may edit only test/handlers/, and its Bash may only run Jest
// with a few flags and read-only git commands, so an accidental shell edit (sed -i, a heredoc, a redirect) can't change a
// handler. It can't stop a deliberate one: the tests the agent writes are code, and Jest runs them.
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));

// Jest flags that neither write files nor load code from a path (--config, --globalSetup), nor wait for input (--watch).
const JEST_FLAGS = new Set(['--ci', '--silent', '--verbose', '--runInBand', '-i', '--bail', '--coverage=false', '--no-coverage']);
const JEST_FLAGS_WITH_VALUE = new Set(['-t', '--testNamePattern']);

function jestArgsAllowed(args) {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-')) continue; // a test path or path pattern
    if (JEST_FLAGS.has(arg)) continue;
    if (JEST_FLAGS_WITH_VALUE.has(arg) && i + 1 < args.length) { i++; continue; }
    if (arg.startsWith('--testNamePattern=')) continue;
    return false;
  }
  return true;
}

// The words the shell passes on, with quotes removed (`"--watch"` and `--wa'tch'` are both --watch), or null when the
// command has an unbalanced quote. With no $ or backslash allowed, quotes are the only quoting left to undo.
function shellWords(command) {
  const word = /(?:"[^"]*"|'[^']*'|[^\s"'])+/g;
  if (command.replace(word, '').trim() !== '') return null;
  return (command.match(word) ?? []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, '$1$2'));
}

function bashAllowed(command) {
  // No shell metacharacters: chaining, pipes, redirects, substitution, escapes, newlines.
  if (/[;&|<>`$\\\n\r]/.test(command)) return false;
  const words = shellWords(command);
  if (!words) return false;
  if (words[0] === 'npx' && words[1] === 'jest') return jestArgsAllowed(words.slice(2));
  if (words[0] === 'git' && ['status', 'diff', 'log', 'show'].includes(words[1])) {
    return !words.some((w) => w.startsWith('--output') || w === '--ext-diff' || w.startsWith('--textconv'));
  }
  return false;
}

if (input.tool_name === 'Bash') {
  const command = (input.tool_input?.command ?? '').trim();
  if (!bashAllowed(command)) {
    console.error(
      `custom-resource-tester may only run \`npx jest [paths] [-t <name>|--testNamePattern[=]<name>] ` +
        `[${[...JEST_FLAGS].join('|')}]\` ` +
        `or read-only git commands (status, diff, log, show) in Bash (tried: ${command}). ` +
        'Use Read, Grep and Glob to read, and Edit or Write for files under test/handlers/.',
    );
    process.exit(2);
  }
  process.exit(0);
}

const file = input.tool_input?.file_path;
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');

if (!rel.startsWith('test/handlers/')) {
  console.error(`custom-resource-tester may only edit test/handlers/ (tried ${rel}). Report bugs instead of fixing them.`);
  process.exit(2);
}
