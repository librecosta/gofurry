#!/usr/bin/env bash
set -euo pipefail
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=credential.https://github.com.helper
export GIT_CONFIG_VALUE_0='!gh auth git-credential'
if [ -z "$GH_TOKEN" ]; then
  echo "::error::Set LIBRECOSTA_DEPENDENCIES_READ for read-only access to librecosta/identity-go"
  exit 1
fi
git ls-remote --exit-code https://github.com/librecosta/identity-go.git HEAD >/dev/null
go -C services/api mod download -json github.com/librecosta/identity-go |
  jq -er 'select(.Path == "github.com/librecosta/identity-go" and .Version == "v0.1.2" and .Sum and (has("Replace") | not)) | "\(.Path)@\(.Version)"'
git diff --exit-code -- services/api/go.mod services/api/go.sum
