# Engineering playbook

## Local setup

From the repository root, run `task install` and `task tools` with the pinned [Node](../.node-version), [pnpm](../package.json) and [Go](../services/api/go.mod) versions and Task. Use the existing native Windows environment and private development services. Keep current configuration when present.

For a fresh checkout copy [the API example](../config.example.yaml) to `config.yaml` and [the Web example](../apps/web/config.example.yaml) to `apps/web/config.yaml`. Set `server.web_read_token` on the API and use the same `web_read_token` on Web. Generate a separate `nsfw_confirmation_key` only for Web. Run this twice for two independent values, keeping both private.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Keep the local Web origin and API loopback address aligned. The shell and Start can run without a populated catalog. For product work configure the existing development PostgreSQL, Valkey, object storage and necessary private integrations. Use the actual development bucket. Keep database, API, management and storage credentials out of logs and Git.

| Command | Purpose |
| --- | --- |
| `task dev` | Run the API and Web together, including Start, its Gallery and Workspace. |
| `task dev:api` | Run the API on port 17321. Check `/livez`, `/readyz` and `/api/v1/status`. |
| `task dev:web` | Run Web, Start and Workspace with HMR on port 17320. |
| `task stop` | Stop both local services. Use `task stop:web` or `task stop:api` for one. |
| `task dev:start` | Optional UI-only development at http://127.0.0.1:17323/start/. |
| `task check:start` | Typecheck the client, Vite config and browser tests. |
| `task build:start` | Build the static client into `apps/start/dist/` with base `/start/`. |
| `task preview:start` | Serve the build at http://127.0.0.1:17325/start/. |
| `task stop:start` | Stop this checkout's optional standalone and preview servers. |
| `task dev:workspace` | Run the [Workspace UI](../docs/workspace.md) at http://127.0.0.1:17326/workspace/. |
| `task check:workspace` | Typecheck Workspace and Vite, run unit and dependency tests, and verify the production module graph in memory. |
| `task build:workspace` | Build the standalone client into `apps/workspace/dist/`. |
| `task stop:workspace` | Stop this checkout's standalone Workspace server. |

Open `/start/` and the development Gallery at `/start/lab/ui/` on the configured Web origin (default http://127.0.0.1:17320). Keep the same origin for existing browser data, account and weather requests. Sign-in uses the existing local Identity service and registered Web callback. After `task build:start`, run `pnpm --filter @gofurry/start exec playwright test` for isolated browser checks.

Pass `CONFIG=<path>` to select a different YAML for a task. Web also accepts `GOFURRY_WEB_CONFIG_FILE`. API configuration comes from a single explicit `--config` file. Runtime startup never applies migrations.

## Web browser baseline

| Tier | Chromium, Android WebView, Edge | Firefox | Safari, iOS Safari, WKWebView | Experience |
| --- | --- | --- | --- | --- |
| 1 | 120+ | 121+ | 17+ | Full design and features |
| 2 | 90+ | 90+ | 15.4+ | Core functionality including navigation, account, confirmation, search and Start |
| 3 | Chromium and WebView 80–89 | 78–89 | 14–15.3 | Best effort for public SSR, links, reading and basic search |

Other old vendor engines receive best effort. IE, EdgeHTML, non-ESM browsers and engines missing essential security capabilities are outside support.

- Vite targets Tier 2 for client JavaScript and extracted CSS. Keep SSR, Nitro and server functions on the existing Node runtime. Syntax transforms do not supply runtime APIs. Check new browser APIs and lazy dependencies against Tier 2.
- Reuse `parseURL` with the appropriate URL policy, `withRequestSignal` through body decoding and `shortcutID` for local shortcuts. Fail closed for missing security capabilities and isolate optional enhancements. Keep dependency fixes limited to missing APIs in the browser entry before imports use them.
- Provide readable base colors, scrollable controls and viewport fallbacks. Guard enhanced token definitions with `@supports`. Blur, animation, color mixing and advanced chart interactions may degrade.
- Run `pnpm --filter @gofurry/web exec playwright test compatibility.spec.ts` after a production Web build. Report real engine coverage separately from missing-API simulations.

## Schema and verification

- Check `task migrate ACTION=status` against the intended development database. For a migration change, verify the target and recoverable backup, quiesce writers, run `task migrate ACTION=up` with maintenance credentials and recheck status. Keep configured development databases in sync. Refresh [runtime grants](../deploy/database/grants.sql) in the appropriate deployment context. Never edit an applied migration.
- Edit query sources and run `task sql:generate` and `task sql:check`. TanStack generates `routeTree.gen.ts`. Leave generated files to their tools.
- `task check:fast` checks tool versions, formatting, Go vet and tests, and TypeScript. `task check:build` includes native API and SSR builds. Use targeted Playwright tests for affected routes and `task check:hmr` for development rendering. Match verification to the change.
- Exercise operator flows through Admin. For database, Management or Harvest work, distinguish isolated test results, migration status on the real development database and actual native HTTP or Worker behavior. Keep destructive fixtures, replays and test resets off shared data. Use the [Taskfile](../Taskfile.yml) for isolated checks.
- Keep [local evidence](../.gitignore) under `.local/`. Record gaps explicitly. Reuse valid evidence for unchanged behavior.

## Delivery

Review the diff, commit related changes and push `origin/develop` after verification. Ordinary work can report CI pending. Complete relevant checks before accepting releases, migrations and changes to security or service contracts.

For a release, summarize notable changes since master in the [changelog](../CHANGELOG.md). Open one Release PR from this repository's `develop` to `master`. Merge the current master into develop first if the base has advanced. The [workflow](../.github/workflows/check.yml) checks the PR merge tree against the source commit. It reuses fast checks only from a successful develop push for that SHA, otherwise it runs them on the PR.

Require `release`, `database` and `collection` on the PR. The image verifier checks all three jobs, including the account, gallery and Valkey migration step and the catalog server contract step. [Browser Regression](../.github/workflows/browser-regression.yml) runs separately on master and on demand. Use a merge commit. Automatic publication requires the merged PR, both tested parents, the same tree and successful release jobs. A changed base or source requires fresh verification. Record the verified linux/amd64 digests and full SHA before manual deployment. Create the formal release only after production acceptance. Admin verifies its integration against the resulting GoFurry master. For urgent image builds use [Manual Publish](../.github/workflows/manual-publish.yml). See [deployment](../deploy/README.md).
