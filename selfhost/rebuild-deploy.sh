#!/usr/bin/env bash
# Rebuilds the `deploy` branch: `main` plus every topic branch, merged in the order listed below.
#
# The old `deploy` is thrown away and made again, so `deploy` never holds work of its own.
# Nothing is pushed.
#
# Usage: bash selfhost/rebuild-deploy.sh

set -euo pipefail

BASE=main
TARGET=deploy
BRANCHES=(undo-after-draw leaderboard no-purge-warning local-font selfhost)

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

has_ref() {
  git rev-parse --verify --quiet "$1" >/dev/null
}

# Everything runs inside main(), so bash has read the whole file before git replaces the working
# files, this script included.
main() {
  cd "$(git rev-parse --show-toplevel)"

  if ! git diff --quiet || ! git diff --cached --quiet; then
    fail "there are uncommitted changes. Commit or stash them first."
  fi
  has_ref "refs/heads/$BASE" || fail "branch $BASE not found."

  # A branch that only exists on origin (a fresh clone, the other PC) is merged from there.
  local refs=() warnings=() branch
  for branch in "${BRANCHES[@]}"; do
    if has_ref "refs/heads/$branch"; then
      refs+=("$branch")
      if has_ref "refs/remotes/origin/$branch" && ! git merge-base --is-ancestor "origin/$branch" "$branch"; then
        warnings+=("origin/$branch has commits that the local $branch lacks. The local one was used.")
      fi
    elif has_ref "refs/remotes/origin/$branch"; then
      refs+=("origin/$branch")
    else
      fail "branch $branch not found, neither here nor on origin."
    fi
  done

  git switch --quiet -C "$TARGET" "$BASE"

  local i ref
  for i in "${!refs[@]}"; do
    ref="${refs[$i]}"
    echo "Merging $ref ($(git rev-parse --short "$ref"))"
    if ! git merge --no-ff --no-edit --quiet "$ref"; then
      echo >&2
      echo "ERROR: $ref does not merge cleanly. The merge is left open on $TARGET." >&2
      echo "  To give up:  git merge --abort" >&2
      echo "  To go on:    fix the files, git add them, git commit, then merge the rest by hand:" >&2
      echo "               ${refs[*]:$((i + 1))}" >&2
      exit 1
    fi
  done

  echo
  echo "$TARGET is ready at $(git rev-parse --short HEAD): $BASE + ${#refs[@]} branches."
  if [ "${#warnings[@]}" -gt 0 ]; then
    printf 'WARNING: %s\n' "${warnings[@]}"
  fi
  echo "Next: npm ci, npm run test, then bash selfhost/build-image.sh"
}

main "$@"; exit
