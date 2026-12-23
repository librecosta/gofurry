ARG NODE_IMAGE=node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
FROM ${NODE_IMAGE} AS build
WORKDIR /workspace
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY packages/account/package.json packages/account/package.json
COPY packages/browser/package.json packages/browser/package.json
COPY apps/start/package.json apps/start/package.json
COPY apps/workspace/package.json apps/workspace/package.json
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY apps/web/ apps/web/
COPY packages/account/ packages/account/
COPY packages/browser/ packages/browser/
COPY apps/start/ apps/start/
COPY apps/workspace/ apps/workspace/
COPY services/api/internal/catalog/game_genre_palette.json services/api/internal/catalog/game_genre_palette.json
RUN pnpm --filter @gofurry/web build

FROM scratch AS artifacts
COPY --from=build /workspace/apps/web/.output/ /
