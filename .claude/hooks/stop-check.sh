#!/usr/bin/env bash
# Stop hook: when source, handler or test files have uncommitted changes, the unit tests must pass before a turn ends.
# Exit 2 sends the failures back to Claude. A passing result is remembered for the exact change set, so turns that
# don't touch those files again don't rerun Jest. The full gate (npx projen build) stays with the task, not every turn.
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Code only: a docs change such as handlers/CLAUDE.md doesn't need a test run.
paths=(':(glob)src/**/*.ts' ':(glob)handlers/**/*.ts' ':(glob)test/**/*.ts' ':(glob)test/**/*.snap' ':(glob)test/fixtures/**')
[ -n "$(git status --porcelain -- "${paths[@]}" 2>/dev/null)" ] || exit 0
[ -d node_modules ] || exit 0 # fresh worktree before npm ci: nothing to run yet

key=$({
  git diff HEAD -- "${paths[@]}"
  git ls-files -z --others --exclude-standard -- "${paths[@]}" | xargs -0 cat 2>/dev/null
} | git hash-object --stdin)
state="$(git rev-parse --git-path claude-stop-check)"
[ "$(cat "$state" 2>/dev/null)" = "$key" ] && exit 0

if out=$(npx jest --ci --silent --coverage=false 2>&1); then
  echo "$key" >"$state"
  exit 0
fi

printf '%s\n' "$out" | tail -n 60 >&2
echo "Unit tests are failing (npx jest). Fix them before you finish, or tell the user why you can't." >&2
exit 2
