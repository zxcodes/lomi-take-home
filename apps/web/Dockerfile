# syntax=docker/dockerfile:1
# Build context: the repo root.

# Slim (glibc), not Alpine: Node's musl builds are experimental tier, and the worker uses the same base.
FROM node:24.21.0-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20 AS base
# Corepack installs the pnpm that the root package.json pins in packageManager.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 PNPM_HOME=/pnpm PATH=/pnpm:$PATH TURBO_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS prune
COPY . .
# The same turbo the lockfile pins, without installing the whole workspace first.
RUN pnpm dlx "turbo@$(node -p 'require("./package.json").devDependencies.turbo')" \
  prune @doc-review/web --docker

FROM base AS build
COPY --from=prune /repo/out/json/ ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /repo/out/full/ ./
# The pruned tree keeps workspace packages only; Vite resolves the base config apps/web extends.
COPY tsconfig.base.json ./
RUN pnpm turbo run build --filter=@doc-review/web

FROM node:24.21.0-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20
WORKDIR /app
# Nitro's output inlines every dependency and carries the client assets in .output/public.
COPY --from=build /repo/apps/web/.output ./.output
USER node
CMD ["node", ".output/server/index.mjs"]
