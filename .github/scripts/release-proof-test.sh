#!/usr/bin/env bash
# Exercise only the verification entry point. No registry or GitHub credentials.
set -euo pipefail
export GITHUB_SHA=merge GITHUB_REPOSITORY=local/project
git() {
  case "$1" in
    show) echo 'base head' ;;
    rev-parse) echo tree ;;
    *) return 1 ;;
  esac
}
gh() {
  case "$2" in
    */pulls) echo 42 ;;
    */runs\?*) echo 1 ;;
    */jobs) printf '%s\n' "$FIXTURE_PROOF" ;;
    *) return 1 ;;
  esac
}
export -f git gh
steps=('Release PR #42 on base' job:release job:collection job:database
       'Migrate and verify account, gallery and Redis'
       'Workspace upload and gallery deletion' 'Guest media and download authorization')
export FIXTURE_PROOF
printf -v FIXTURE_PROOF '%s\n' "${steps[@]}"
bash .github/scripts/release-image.sh verify-release
for i in "${!steps[@]}"; do
  subset=("${steps[@]}")
  unset 'subset[i]'
  printf -v FIXTURE_PROOF '%s\n' "${subset[@]}"
  if bash .github/scripts/release-image.sh verify-release 2>/dev/null; then
    echo "Missing successful proof was accepted: ${steps[i]}" >&2
    exit 1
  fi
done
