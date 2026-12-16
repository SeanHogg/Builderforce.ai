# Build context is the REPO ROOT (`docker build -f frontend/Dockerfile .`): the repo is ONE pnpm workspace with ONE
# lockfile, and the frontend depends on sibling workspace packages (studio, sdk, brain-embedded, …), so the install runs
# at the root, filtered to the frontend and what it depends on.
FROM node:24-bullseye

# The pnpm version the root package.json pins (`packageManager`), resolved by corepack.
RUN corepack enable

WORKDIR /app
COPY . .

RUN pnpm install --frozen-lockfile --filter "{./frontend}..."

WORKDIR /app/frontend
# Same build and deploy as CI (.github/workflows/release.yml): OpenNext build, then wrangler's dry-run bundle,
# then that exact bundle uploaded with `--no-bundle`.
RUN pnpm run cf-build

CMD ["pnpm", "run", "cf-deploy:bundle"]
