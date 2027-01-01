# Updating the vendored BFI engines

Use GitHub Actions artifacts from [builderforce-inference](https://github.com/SeanHogg/builderforce-inference/actions/workflows/release.yml). A successful Release run on main may have built both packages, only one, or neither. Inspect its artifact list before selecting the run. The npm version alone does not identify the build or its Rust toolchain notices.

```sh
gh api repos/SeanHogg/builderforce-inference/actions/runs/<id>/artifacts --jq '.artifacts[].name'
```

- Native builds need `bfi-node-<platform>-<arch>` and matching `notices-<platform>-<arch>` artifacts for every shipped platform.
- Web builds need `bfi-web` with both wasm variants and `notices-web`.

The dedicated `bfi-node.yml` and `bfi-web.yml` workflows on main also supply valid builds. Use the run ID for the relevant package. A combined release that built both uses one ID for both commands. If a package was skipped, use the successful run that built it. CLI installers cannot supply these artifacts.

Set `BFI_REPO` to an isolated inference checkout at the selected commit. From the application repository root, run the commands for each updated package.

```sh
node scripts/vendor-bfi-node.mjs --run <native-run-id>
node scripts/vendor-bfi-node.mjs --check
node scripts/vendor-bfi-web.mjs --run <web-run-id>
node scripts/vendor-bfi-web.mjs --check
```

Check each SOURCE.json against the selected run and commit. Review the generated files, notices, version and hashes together before committing. Run `node --test scripts/lib/vendoredBuild.test.mjs scripts/lib/bfiNodeInterface.test.mjs` for the provenance and interface checks. `index.js` and the native addons must have the same interface number: vendoring and `--check` refuse a pair that differs.

## Pending: interface 5 (`BfiEngine.fit`)

The vendored native addons are interface 4: they have no `BfiEngine.fit`. `packages/bfi-node/index.d.ts` and `index.js` must keep matching those binaries, so neither declares the method — `packages/brain-embedded/src/pageEngines/bfiModule.ts` declares `BfiModule.fit?` as an optional member, and callers must keep treating it as absent. Until the re-vendor below happens, `fit` is unavailable at runtime and hosts fall back to the estimate-based fit in `packages/local-inference`.

Re-vendoring from a run whose `crates/bfi-node/src/lib.rs` states `INTERFACE: u32 = 5` brings `BfiEngine.fit` for all four platforms together with the updated `index.js`, `index.d.ts`, notices and SOURCE.json — vendor and review them as one change, then the optional `fit?` declaration becomes live with no further TypeScript edit.
