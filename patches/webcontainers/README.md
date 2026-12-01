# WebContainers package patches

The API, studio, browser Run target and VS Code launcher install the same pinned WebContainers release, `2026.11.30` (upstream commit `61727af`). Their pnpm lockfiles verify the shared package patches here.

The browser and core patches backport manifest object storage from upstream commit `a6b5253`. The browser patch also includes launcher resource and security diagnostics from `c781f32`. They include the source, compiled modules, declarations and the bundled launcher served by the IDE.

To reproduce the bundles, apply the runtime source changes to the release tag, build `packages/core`, then run the browser package build with the tag's lockfile. The patch base is the published npm package. The product Chromium acceptance tests in `qa-e2e/tests/webcontainer-manifest.spec.ts` exercise the installed artifacts for both hosts.

