#!/usr/bin/env bash
# Builds the Docker image of the `deploy` branch and saves it as one file to carry to the server.
#
# The image is tagged with the date and the commit, for example terraformingmars:20261130-1a2b3c4.
#
# Usage: bash selfhost/build-image.sh
#
# Settings, as environment variables:
#   PLATFORM    where the image will run. Default linux/arm64 (for example a Raspberry Pi 5).
#               Use linux/amd64 for a normal PC.
#   IMAGE       image name. Default terraformingmars.
#   OUT_DIR     folder for the saved file. Default local/images, which git ignores.
#   SAVE        0 builds the image without saving the file. Default 1.
#   ANY_BRANCH  1 allows a branch other than deploy. Default 0.

set -euo pipefail

PLATFORM="${PLATFORM:-linux/arm64}"
IMAGE="${IMAGE:-terraformingmars}"
OUT_DIR="${OUT_DIR:-local/images}"
SAVE="${SAVE:-1}"
ANY_BRANCH="${ANY_BRANCH:-0}"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

main() {
  cd "$(git rev-parse --show-toplevel)"

  local branch
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if [ "$branch" != deploy ] && [ "$ANY_BRANCH" != 1 ]; then
    fail "you are on $branch, not deploy. Switch to deploy, or set ANY_BRANCH=1."
  fi
  # The tag names a commit, so the files that are built must be exactly that commit.
  if ! git diff --quiet || ! git diff --cached --quiet; then
    fail "there are uncommitted changes. Commit or stash them first."
  fi

  local tag arch
  tag="$(date +%Y%m%d)-$(git rev-parse --short HEAD)"
  arch="${PLATFORM##*/}"

  echo "Building $IMAGE:$tag for $PLATFORM"
  docker build --platform "$PLATFORM" --tag "$IMAGE:$tag" .

  if [ "$SAVE" != 1 ]; then
    echo "Built $IMAGE:$tag. Not saved to a file."
    return
  fi

  local file="$OUT_DIR/$IMAGE-$tag-$arch.tar.gz"
  mkdir -p "$OUT_DIR"
  echo "Saving $file"
  docker save "$IMAGE:$tag" | gzip > "$file"

  echo
  echo "Done: $file ($(du -h "$file" | cut -f1))"
  echo "On the server:"
  echo "  docker load -i $(basename "$file")"
  echo "  then set   image: $IMAGE:$tag   in the compose file"
}

main "$@"; exit
