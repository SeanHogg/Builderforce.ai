# Build context: the REPO ROOT (scripts/test-cleanup-docker.sh passes it). The repo is ONE pnpm workspace with ONE
# lockfile, so the install runs at /repo, filtered to agent-runtime and the workspace packages it uses.
FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    git \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/agent-tools/patches packages/agent-tools/patches
COPY agent-runtime/patches agent-runtime/patches
COPY frontend/patches frontend/patches
COPY clients/vscode/patches clients/vscode/patches
RUN pnpm fetch --frozen-lockfile

COPY . .
# `/**`: pnpm 10 matches `{./agent-runtime}` against that one directory; the glob adds its ui and extensions/*.
RUN pnpm install --offline --frozen-lockfile --filter "{./agent-runtime/**}..."
COPY agent-runtime/scripts/docker/cleanup-smoke/run.sh /usr/local/bin/openagentNode-cleanup-smoke
RUN chmod +x /usr/local/bin/openagentNode-cleanup-smoke
WORKDIR /repo/agent-runtime

ENTRYPOINT ["/usr/local/bin/openagentNode-cleanup-smoke"]
