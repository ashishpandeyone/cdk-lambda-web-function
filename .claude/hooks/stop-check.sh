#!/usr/bin/env bash
# Stop hook: when source, handler or test files have uncommitted changes, the unit tests must pass before a turn ends.
# Exit 2 sends the failures back to Claude, once for each change set: if Claude stops again without changing anything,
# in this turn or a later one, the turn ends with a warning to the user and nothing reruns, so failures Claude mustn't
# fix itself (a snapshot diff) can't trap it in a loop. (stop_hook_active isn't enough: another Stop hook's block sets it too, and then Claude would never see the
# failures.) A passing result is remembered for the exact change set, commit and installed dependencies, so turns that
# don't touch those again don't rerun Jest. The full gate (npx projen build) stays with the task, not every turn.
set -uo pipefail
cat >/dev/null # the hook input isn't needed
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Code, and what decides how it's tested. A docs change such as handlers/CLAUDE.md doesn't need a test run.
paths=(':(glob)src/**/*.ts' ':(glob)handlers/**/*.ts' ':(glob)test/**/*.ts' ':(glob)test/**/*.snap' ':(glob)test/fixtures/**'
  '.projenrc.ts' 'package-lock.json')
[ -n "$(git status --porcelain -- "${paths[@]}" 2>/dev/null)" ] || exit 0
[ -d node_modules ] || exit 0 # fresh worktree before npm ci: nothing to run yet

key=$({
  git rev-parse HEAD
  cat node_modules/.package-lock.json 2>/dev/null # what npm actually installed, --no-save installs included
  git diff HEAD -- "${paths[@]}"
  git ls-files -z --others --exclude-standard -- "${paths[@]}" | xargs -0 cat 2>/dev/null
} | git hash-object --stdin)
passed="$(git rev-parse --git-path claude-stop-check)"
reported="$(git rev-parse --git-path claude-stop-check-reported)"
[ "$(cat "$passed" 2>/dev/null)" = "$key" ] && exit 0

# A failure already shown for this exact change set: nothing it depends on has changed, so don't rerun it, just warn.
# The marker holds the key, then what failed.
if [ "$(sed -n 1p "$reported" 2>/dev/null)" = "$key" ]; then
  printf '{"systemMessage": "%s, unchanged since Claude was shown the errors. Run it to see them."}\n' "$(sed -n 2p "$reported")"
  exit 0
fi

# The construct tests load the bundled handlers from assets/ (git-ignored, so missing in a fresh worktree, and stale
# after a handler edit): bundle them first.
if ! out=$(npx projen bundle:handlers 2>&1); then
  what="Bundling the handlers failed (npx projen bundle:handlers)"
elif ! out=$(npx jest --ci --silent --coverage=false 2>&1); then
  what="Unit tests are failing (npx jest)"
else
  echo "$key" >"$passed"
  exit 0
fi

printf '%s\n%s\n' "$key" "$what" >"$reported"
printf '%s\n' "$out" | tail -n 60 >&2
echo "$what. Fix it before you finish, or tell the user why you can't." >&2
exit 2
