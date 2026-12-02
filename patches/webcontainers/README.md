# WebContainers package patches

The API, studio, browser Run target and VS Code launcher install the same pinned WebContainers release, `2026.11.30` (upstream commit `61727af`). Their pnpm lockfiles verify the shared package patches here.

The browser and core patches backport manifest object storage from upstream commit `a6b5253` and Valkey from `1d15cf4`. The runtime fetches the pinned Valkey WASM, checks its SHA-256 before compilation, and starts it in the process worker. The four consumers declare its SQL dependencies through pnpm package extensions. The browser patch also includes launcher resource and security diagnostics from `c781f32`. They include the source, compiled modules, declarations and the bundled launcher served by the IDE.

The object storage, Valkey and diagnostics runtime tree is upstream commit `d7520e8` on `wc-product-resource-build`. To reproduce the bundles, check out that commit, apply the checked-in core patch’s `src/installer/registry.ts` change to the matching source file, build `packages/core`, then run the browser package build with the tag's lockfile. The patch base is the published npm package. The product Chromium acceptance tests in `qa-e2e/tests/webcontainer-manifest.spec.ts` exercise the installed artifacts for both hosts.


The npm installer retries a GET once when the connection resets while reading its response body. HTTP authorization failures and cancellation stay terminal. The Chromium acceptance exercises the compiled process worker. The frontend registry test covers interrupted transfers and cancellation deterministically.
