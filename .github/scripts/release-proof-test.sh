#!/usr/bin/env bash
# Exercise the proof and tag policies without registry or GitHub credentials.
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
       'Migrate and verify account, gallery and Valkey'
       'Verify catalog server contracts')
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

# Simulate an already published pair. A failed pull check must prevent promotion.
export GITHUB_REPOSITORY=librecosta/gofurry GITHUB_ACTOR=fixture GH_TOKEN=fixture
export GITHUB_SHA=0123456789012345678901234567890123456789
export RELEASE_VERSION="sha-$GITHUB_SHA"
export GITHUB_STEP_SUMMARY=/dev/null GITHUB_ENV=/dev/null
git() { [[ "$*" == 'rev-parse HEAD' ]] && echo "$GITHUB_SHA"; }
gh() { [[ "$2" == */git/ref/heads/master ]] && echo "${MASTER_TIP:-$GITHUB_SHA}"; }
docker() {
  case "$1" in
    login) cat >/dev/null ;;
    pull) echo "pull $4" >&2 ;;
    image)
      case "$4" in
        *RepoDigests*) echo "${5%:*}@sha256:${GITHUB_SHA}000000000000000000000000" ;;
        *Architecture*) echo linux/amd64 ;;
        *revision*) echo "${REVISION:-$GITHUB_SHA}" ;;
        *source*) echo "https://github.com/$GITHUB_REPOSITORY" ;;
        *version*) echo "$RELEASE_VERSION" ;;
        *) return 1 ;;
      esac ;;
    tag) echo "tag $3" ;;
    push) echo "push $2" ;;
    *) return 1 ;;
  esac
}
export -f git gh docker
pair() {
  GITHUB_EVENT_NAME=$1 GITHUB_REF="refs/heads/$2" bash .github/scripts/release-image.sh publish gofurry-api gofurry-web
}
for event in push workflow_dispatch; do
  log=$(pair "$event" master)
  [[ $(grep -c '^push .*:latest$' <<< "$log") == 2 ]]
done
log=$(pair workflow_dispatch develop)
[[ $(grep -c '^Verified registry pull .*:sha-' <<< "$log") == 2 && "$log" != *"push "* ]]
log=$(MASTER_TIP=advanced pair workflow_dispatch master)
[[ $(grep -c '^Verified registry pull .*:sha-' <<< "$log") == 2 && "$log" != *"push "* ]]
if pair push develop || pair workflow_dispatch other || REVISION=wrong pair workflow_dispatch master; then
  echo 'Invalid publisher, ref or revision accepted' >&2
  exit 1
fi
