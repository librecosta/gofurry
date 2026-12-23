# GoFurry Workspace

[Workspace](../apps/workspace/) is a client-rendered React application for personal resources. Its [entry](../apps/workspace/src/main.tsx) owns the header, navigation drawer and gallery. The gallery is an empty state. It makes no resource requests and offers no uploads or folder operations.

## Run and verify

- Run `task dev` for same-origin account work. Open `/workspace/` on the configured Web origin. Stop with `task stop`.
- `task dev:workspace` serves the isolated UI at http://127.0.0.1:17326/workspace/. This listener has no account backend. Use browser fixtures for signed states or use the integrated origin for sign-in. Stop with `task stop:workspace`.
- `task check:workspace` checks the client and Vite configuration. It also runs in `task check:fast`. `task build:workspace` writes `apps/workspace/dist/`.
- Run `pnpm --filter @gofurry/web build`, then `pnpm --filter @gofurry/web exec playwright test workspace.spec.ts` for production routing and browser checks with isolated account responses.

Web mounts Workspace's Vite middleware during development. In production the [Nitro handler](../apps/web/server/workspace-handler.ts) serves the built shell without SSR or a separate process. Both normalize `/workspace` and `/workspace/index.html` to `/workspace/` with the query intact. Missing assets return 404. Only hashed assets under `/workspace/assets/` are immutable. Keep the shell private, unindexed and uncached. The script policy hashes the exact inline theme initializer.

## Account and preferences

Main and Start link to Workspace from their signed-in menus. One [shared account reader](../packages/account/current.ts) checks the foreground session. Only a signed [profile](accounts.md#membership) opens the gallery. Sign-in preserves the path, query and fragment. The account menu links to the localized account page on Main. Recovery also goes there. Sign-out uses the current session tag and broadcasts invalidation through the shared client. No profile or tier is embedded in HTML or saved in local preferences.

The independent [preferences](../apps/workspace/src/preferences.ts) use `gofurry.workspace.locale` and `gofurry.workspace.theme`. Defaults follow the browser language and system appearance. Keep the pre-paint theme key in sync with [index.html](../apps/workspace/index.html). The shared cookie notice uses the existing site-wide acknowledgement.
