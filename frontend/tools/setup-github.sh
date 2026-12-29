#!/usr/bin/env bash
# One-time setup of the GitHub repository, after the first push.
#   ./frontend/tools/setup-github.sh owner/repo
# Needs the GitHub CLI, signed in as someone who can change the repo's settings.
set -euo pipefail
repo="${1:?usage: $0 owner/repo}"

echo "==> Labels"
gh label create song-request --repo "$repo" --force --color FFC22E --description "Someone asked for a song"
gh label create song-fix     --repo "$repo" --force --color FFC22E --description "Someone sent words or timing for a song"
gh label create accepted     --repo "$repo" --force --color 12B5A5 --description "Yes to this: opens a pull request"
gh label create needs-words  --repo "$repo" --force --color FF3D7F --description "The track is ready, the words aren't"
gh label create convert      --repo "$repo" --force --color 6B2FA0 --description "Make the karaoke track again"

echo "==> Let Actions open pull requests"
gh api -X PUT "repos/$repo/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true

echo "==> Publish the site from Actions"
gh api -X POST "repos/$repo/pages" -f build_type=workflow >/dev/null 2>&1 ||
  gh api -X PUT "repos/$repo/pages" -f build_type=workflow >/dev/null

echo "==> Audio inbox (a draft release, so only maintainers can see it)"
if [ -z "$(gh api "repos/$repo/releases" --jq '.[] | select(.draft and .name == "Audio inbox") | .id')" ]; then
  gh release create audio-inbox --repo "$repo" --draft --title "Audio inbox" \
    --notes "Never publish this release. Drop recordings here, named after their request: 12.mp3 for request #12."
fi

gh workflow run site.yml --repo "$repo" || true
echo "Done. The site will be at: $(gh api "repos/$repo/pages" --jq .html_url)"
