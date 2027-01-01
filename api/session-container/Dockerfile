# Session Runner — the Cloudflare Container behind SessionContainerDO (Agent World phase F).
# A paid Creation Session's alarm (SessionScheduleDO) starts this image and proxies POST /run
# to server.mjs: a headless Chromium loads the board with a run-scoped session, runs its Play
# once (the session's runtime scheduler fires its due work), reports, and the process EXITS so
# the container stops and ManagedContainerDO records its minutes. Self-contained, no build
# step (mirrors api/qa-container), referenced by `image = "./session-container/Dockerfile"`.
#
# IMAGE SIZE: same reasoning as qa-container — node-slim plus ONLY Chromium and its OS deps
# (the full Playwright image blows Cloudflare's 2000MB container limit).
FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json ./

# Install the playwright client and the web-container runtime (pinned EXACTLY in
# package.json: @seanhogg/builderforce-webcontainers, which ships `bfwc-launch`),
# then only the chromium browser + its system libraries (`--with-deps` runs apt-get; needs
# root). Drop caches afterward.
RUN npm install --no-audit --no-fund \
  && npx playwright install --with-deps chromium \
  && npm cache clean --force \
  && rm -rf /var/lib/apt/lists/* /root/.npm

COPY server.mjs sessionState.mjs sessionBrowserState.mjs chatPublisher.mjs runResult.mjs runReport.mjs modelRelay.mjs projectFiles.mjs workforceChannel.mjs workforceRun.mjs sessionAgents.mjs ./
# The launcher `agents` plugin (WC-G019). The image's build context is this directory, which cannot see the monorepo's
# source-only packages, so the plugin is built by the ONE path every deploy takes: `npm run deploy:worker` (api/package.json)
# runs `build:session-plugin` (buildPlugin.mjs) before `wrangler deploy` builds this image. A missing plugins/ fails this COPY.
COPY plugins ./plugins
# The third-party notices of those bundles, written by the same build.
RUN test -s plugins/THIRD_PARTY_NOTICES

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.mjs"]
