# Build context is the REPO ROOT (`docker build -f frontend/Dockerfile .`): the frontend links sibling
# packages (`link:../packages/studio`, `link:../packages/*`), so they must be inside the context.
FROM node:24-bullseye

# The pnpm version package.json pins (`packageManager`), resolved by corepack.
RUN corepack enable

WORKDIR /app
COPY . .

WORKDIR /app/frontend
RUN pnpm install --frozen-lockfile
# Same build and deploy as CI (.github/workflows/release.yml): OpenNext build, then wrangler's dry-run bundle,
# then that exact bundle uploaded with `--no-bundle`.
RUN pnpm run cf-build

CMD ["pnpm", "run", "cf-deploy:bundle"]
