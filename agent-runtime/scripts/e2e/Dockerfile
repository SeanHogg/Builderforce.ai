# Build context: the REPO ROOT (scripts/e2e/*-docker.sh pass it). The repo is ONE pnpm workspace with ONE lockfile, so
# the install runs at /repo, filtered to agent-runtime (with its ui and extensions) and the workspace packages it uses.
FROM node:24-bookworm

RUN corepack enable

WORKDIR /repo

ENV NODE_OPTIONS="--disable-warning=ExperimentalWarning"

# `pnpm fetch` needs only the lockfile and the workspace settings (and the patches they name): the download layer is
# cached until the lockfile changes.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/agent-tools/patches packages/agent-tools/patches
COPY agent-runtime/patches agent-runtime/patches
COPY frontend/patches frontend/patches
COPY clients/vscode/patches clients/vscode/patches
RUN pnpm fetch --frozen-lockfile

COPY . .
# The Canvas A2UI app sources live at apps/shared/BuilderforceKit/Tools/CanvasA2UI, outside this repo, so skip the
# bundle exactly like the release job does.
ENV BUILDERFORCE_AGENTS_A2UI_SKIP_MISSING=1

# `/**`: pnpm 10 matches `{./agent-runtime}` against that one directory; the glob adds its ui and extensions/*.
RUN pnpm install --offline --frozen-lockfile --filter "{./agent-runtime/**}..."
WORKDIR /repo/agent-runtime
RUN pnpm build
RUN pnpm ui:build

CMD ["bash"]
