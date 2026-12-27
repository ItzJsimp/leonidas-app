#!/usr/bin/env bash
# Decide if a team release starts now. release-batch.yml runs this every 20 minutes in a full checkout of main.
# Watch-LocalRuntime.ps1 on the owner's computer also asks at 8 AM sharp, because GitHub often skips scheduled runs.
# One release a day: at 8 AM Pacific time, when main has something new. A late run still releases that day.
# It ships the newest commit that passed CI. Newer commits that fail or still run wait for the next day.
# "Release-Urgent: <reason>" in a commit message skips the clock when that commit passed CI. RELEASE_PAUSED=true stops both.
set -euo pipefail
NOW=${NOW:-$(date +%s)}

if [ "${PAUSED:-}" = "true" ]; then echo "Paused: RELEASE_PAUSED is true."; exit 0; fi
IFS=$'\t' read -r TAG PUBLISHED < <(gh release list --exclude-drafts --limit 1 --json tagName,publishedAt --jq '.[0] | [.tagName, .publishedAt] | @tsv')
if [ -z "${TAG:-}" ]; then echo "No earlier release: start the first one by hand."; exit 0; fi

RUNNING=$(gh run list --workflow team-release.yml --limit 10 --json status --jq '[.[]|select(.status!="completed")]|length')
if [ "$RUNNING" != "0" ]; then echo "A team release is still running."; exit 0; fi

# Newest first. A commit counts only when it is on main and newer than the last release.
PASSED=$(gh run list --workflow ci.yml --branch main --status success --limit 50 --json headSha --jq '.[].headSha')
SHA=""
for COMMIT in $(git rev-list "$TAG..HEAD"); do
  if grep -qx "$COMMIT" <<<"$PASSED"; then SHA=$COMMIT; break; fi
done
if [ -z "$SHA" ]; then echo "No commit since $TAG passed CI."; exit 0; fi

# Counted up to the commit that ships: an urgent fix that has not passed CI must not send out older work early.
URGENT=$(git log "$TAG..$SHA" --pretty=%B | grep -ciE '^Release-Urgent:' || true)
if [ "$URGENT" = "0" ]; then
  # Pacific time with its summer time rule spelled out, so no time zone files are needed.
  export TZ='PST8PDT,M3.2.0,M11.1.0'
  SLOT_START=$(date -d "$(date -d "@$NOW" +%F) 08:00" +%s)
  if [ "$NOW" -lt "$SLOT_START" ]; then echo "Next release is at 8 AM Pacific time."; exit 0; fi
  if [ "$(date -d "$PUBLISHED" +%s)" -ge "$SLOT_START" ]; then echo "$TAG already went out today."; exit 0; fi
fi
# Docs-only commits do not need a release.
if ! git diff --name-only "$TAG" "$SHA" | grep -qvE '\.md$'; then echo "Nothing to release since $TAG."; exit 0; fi

REF=main
if [ "$SHA" != "$(git rev-parse HEAD)" ]; then
  # A workflow starts from a branch or tag only, so an older commit needs a name.
  REF=release-cut
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/git/refs/heads/$REF" -f "sha=$SHA" -F force=true >/dev/null 2>&1 ||
    gh api -X POST "repos/$GITHUB_REPOSITORY/git/refs" -f "ref=refs/heads/$REF" -f "sha=$SHA" >/dev/null
fi
echo "Releasing ${SHA:0:10} from $REF (urgent=$URGENT)."
gh workflow run team-release.yml --ref "$REF"
