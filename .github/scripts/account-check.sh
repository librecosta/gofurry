#!/usr/bin/env bash
# GitHub-hosted runner only. Both services belong exclusively to this job.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && -n "$POSTGRES_CONTAINER" && -n "$VALKEY_CONTAINER" ]]
umask 077
dir=$(mktemp -d "$RUNNER_TEMP/account.XXXXXXXX")
trap 'rm -rf -- "$dir"' EXIT
pg() {
  docker exec -i "$POSTGRES_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$1" -d "$2"
}
config() {
  cat > "$dir/$1.yaml" <<EOF
server:
  address: 127.0.0.1:17321
logging:
  slow_request: 1s
database:
  host: 127.0.0.1
  port: 5432
  name: $2
  user: $3
  password: "$4"
  ssl_mode: disable
  connect_timeout: 3s
  max_connections: 5
  min_connections: 0
  max_connection_lifetime: 30m
  max_connection_idle_time: 5m
valkey:
  cache:
    address: 127.0.0.1:6380
  state:
    address: 127.0.0.1:6379
EOF
}
docker exec "$VALKEY_CONTAINER" valkey-cli ping | grep -qx PONG
pg postgres postgres < deploy/database/provision.sql
owner=$(openssl rand -hex 24)
app=$(openssl rand -hex 24)
pg postgres postgres <<EOF
ALTER ROLE gofurry_migrator PASSWORD '$owner';
ALTER ROLE gofurry_runtime PASSWORD '$app';
CREATE DATABASE upgrade_test OWNER gofurry_migrator TEMPLATE template0;
CREATE DATABASE gofurry_restore_ci OWNER gofurry_migrator TEMPLATE template0;
REVOKE ALL ON DATABASE gofurry_restore_ci FROM PUBLIC;
EOF
config empty gofurry gofurry_migrator "$owner"
config upgrade upgrade_test gofurry_migrator "$owner"
config runtime gofurry_account_test gofurry_runtime "$app"
config maintenance gofurry_account_test gofurry_migrator "$owner"
go -C services/api build -o "$dir/api" ./cmd/api
migrate() {
  "$dir/api" migrate up --dir "$2" --config "$dir/$1.yaml"
}
all=services/api/migrations
migrate empty "$all"
pg gofurry_migrator gofurry < deploy/database/grants.sql
pg postgres postgres <<'SQL'
CREATE DATABASE gofurry_account_test TEMPLATE gofurry OWNER gofurry_migrator;
REVOKE ALL ON DATABASE gofurry_account_test FROM PUBLIC;
GRANT CONNECT,TEMPORARY ON DATABASE gofurry_account_test TO gofurry_runtime;
SQL
mkdir "$dir/old"
for sql in "$all"/*.sql; do
  [[ "$sql" < "$all/202612310008" ]] && cp "$sql" "$dir/old/"
done
migrate upgrade "$dir/old"
pg gofurry_migrator upgrade_test < .github/scripts/account-upgrade.sql
cp "$all/202612310008_gallery_pending.sql" "$dir/old/"
migrate upgrade "$dir/old"
migrate upgrade "$all"
migrate upgrade "$all" | grep -Fx 'Applied 0 migrations'
pg gofurry_migrator upgrade_test < .github/scripts/account-verify.sql
echo 'Empty and populated migrations, repeat and legacy sync passed'
# Use exactly the service's client version, including its custom archive format.
config isolated gofurry_restore_ci gofurry_migrator "$owner"
mkdir "$dir/bin"
cat > "$dir/bin/pg_dump" <<'EOF'
#!/usr/bin/env bash
exec docker exec -i -e PGUSER -e PGHOST -e PGPORT -e PGPASSWORD -e PGSSLMODE "$POSTGRES_CONTAINER" "$(basename "$0")" "$@"
EOF
chmod 700 "$dir/bin/pg_dump"
cp "$dir/bin/pg_dump" "$dir/bin/pg_restore"
PATH="$dir/bin:$PATH" go -C services/api test -count=1 -tags integration ./cmd/recovery -json \
  -run '^TestQuarantinedRestore$' -args -recovery-source "$dir/upgrade.yaml" -recovery-target "$dir/isolated.yaml" |
  jq -se 'any(.[]; .Test == "TestQuarantinedRestore" and .Action == "pass")' >/dev/null
echo 'Quarantined PostgreSQL restore passed'
pg gofurry_migrator gofurry_restore_ci < deploy/database/grants.sql
pg gofurry_migrator gofurry_restore_ci <<'SQL'
DO $$
BEGIN
  IF has_database_privilege('gofurry_runtime',current_database(),'CONNECT')
     OR NOT has_table_privilege('gofurry_runtime','gallery_images','SELECT') THEN
    RAISE EXCEPTION 'incorrect quarantine grants';
  END IF;
END $$;
SQL
args=(-account-config "$dir/runtime.yaml" -account-maintenance-config "$dir/maintenance.yaml")
go -C services/api test -count=1 -tags integration -json ./internal/account -args "${args[@]}" |
  node .github/scripts/account-results.mjs
# These live tests opt out without -d1-config. Require each observed pass.
go -C services/api test -count=1 -json ./internal/middleware ./internal/platform \
  -run '^(TestShareAdmissionValkey|TestValkeyLimitLive|TestValkeyLiveBoundsTTLAndLease)$' -args -d1-config "$dir/runtime.yaml" |
  jq -ser '
    if any(.[]; .Action == "skip" or .Action == "fail") then error("Valkey tests incomplete") else . end |
    [.[] | select(.Action == "pass" and .Test) | .Test] | sort |
    if . != ["TestShareAdmissionValkey","TestValkeyLimitLive","TestValkeyLiveBoundsTTLAndLease"]
    then error("Missing live Valkey checks") else .[] end'
if [[ "${GITHUB_BASE_REF:-}" == master ]]; then
  go -C services/api test -count=1 -race -tags integration ./internal/account \
    -run '^Test(AccountDependencies|ShareStatsRecovery|ShareGeneration|ReadSnapshotFences|ConcurrentSnapshotCancellation|GalleryCleanupSlotAndLeaseRecovery)$' -args "${args[@]}"
  go -C services/api test -race ./cmd/recovery ./internal/gallerycheck
fi
