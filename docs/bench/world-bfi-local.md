# Agent World structured edit in a local browser

1 January 2027 • [Web execution design](../specs/web-local-execution.md)

This experiment measures one small JSON edit with the real browser BFI worker API and an independent WebContainers verifier. A correct answer must terminate normally and parse as an object with only the key `color` set to `blue`. A truncated answer, explanatory text or extra key fails. The verifier also reports the effect of stripping a leading empty thinking block separately. That secondary result does not promote a raw failure to a pass.

The worker runs alongside WebContainers. A disposable Node program in the container reads the model output as data and verifies the proposed change. This exercises generation and validation only. It does not drive the real composer, call an Agent World tool, commit a mutation, or verify a rendered preview.

## Reproduce

Run from the Builderforce.ai root. The sibling `builderforce-webcontainers` checkout must have installed dependencies, its browser distribution, `validation/.build/harness.js`, local esbuild WASM and the matching Playwright Chromium shell and full Chromium browser. Place both original GGUF files under `~/.builderforce/models`. Each invocation serves just the selected local model, runtime files and fixture on a loopback port. Playwright blocks off-origin HTTP requests. A failed validator returns a nonzero exit.

```powershell
node --test scripts/bench-world-bfi.test.mjs
node scripts/bench-world-bfi.mjs bonsai webgpu 1 1 --routing
node scripts/bench-world-bfi.mjs bonsai cpu 1 2
node scripts/bench-world-bfi.mjs bonsai cpu 4 2
node scripts/bench-world-bfi.mjs qwen cpu 4 2
node scripts/bench-world-bfi.mjs bonsai webgpu 1 2
node scripts/bench-world-bfi.mjs qwen webgpu 1 2
```

The last two arguments are WASM thread count and total calls on one engine. WebGPU uses the single-thread binding. CPU tests used the Playwright headless shell. WebGPU tests used the full Chromium channel in headless mode. The shell offered no adapter. The full browser offered a non-fallback AMD RDNA 2 adapter. No GPU safety settings were overridden.

The optional `--routing` check uses one round and requires the frontend dependencies. It bundles the Agent World routing control, preference store, host stream and Free client. It supplies a synthetic signed-in Hybrid profile and an 8,192-token engine listing to test routing extremes. The page adapter forwards the short user prompt to the real worker and returns its answer through the streaming API. The oversized prompt reaches an intercepted Free URL. After revocation a device-only stub verifies route selection. This check does not measure the true context cutoff. The loaded WebGPU engine reported 512 tokens with this KV budget.

On the saved routing probe the AMD WebGPU engine initialized in 537 ms, loaded in 8,190 ms and generated the correct answer in 7,948 ms. WebContainers returned code 0. There were zero gateway calls during local execution, one simulated Free request on the oversized input and zero after revocation. This independent observation is excluded from the direct speed ratios.

The user message is `Change the selected button color from red to blue. Reply only with a JSON object with one key "color".` Add the Qwen soft switch ` /no_think` to that model only. The decoding configuration is greedy, streaming, with up to 24 tokens. KV budget 64 MiB and prefix cache 32 MiB. Repeat the same text with a warm prefix on round two. Load includes streaming the local file over loopback. First content is measured at the first nonempty delta. Call time excludes engine initialization, file loading and the subsequent verifier.

## Measurements

| Model | Backend | Load s | First call s | Repeat s | First content s, first / repeat | Strict pass |
|---|---|---:|---:|---:|---|---|
| Bonsai 1.7B Q1_0 | CPU, 1 thread | 5.594 | 57.034 | 14.413 | 42.538 / 1.369 | 2/2 |
| Bonsai 1.7B Q1_0 | CPU, 4 threads | 4.960 | 24.396 | 7.704 | 17.454 / 0.682 | 2/2 |
| Bonsai 1.7B Q1_0 | AMD WebGPU | 21.433 | 9.100 | 3.004 | 5.961 / 0.287 | 2/2 |
| Qwen3 1.7B Q4_K_M | CPU, 4 threads | 18.736 | 176.880 | 49.102 | 133.037 / 5.120 | 0/2 |
| Qwen3 1.7B Q4_K_M | AMD WebGPU | Refused | — | — | — | No generation |

Bonsai returned the correct nine-token patch every time. BFI reported 34 input tokens on both backends, with zero cached on the initial call and 33 cached on the repeat. The warm repeat was 3.17× faster on four-thread CPU and 3.03× on WebGPU. First content improved 25.59× and 20.77× respectively. These are repeated-prompt observations and may include shader warmup. The 10× verified fresh-task target remains unproven.

On identical Bonsai prompts after loading, WebGPU took 6.27× less time than single-thread CPU on the uncached call and 4.80× less on the repeat. Against four-thread CPU these factors were 2.68× and 2.56×. Including initialization, loading and the first generation, the totals were 62.819 s for one CPU thread, 29.686 s for four CPU threads and 31.493 s for WebGPU. Four CPU threads had the shortest observed startup-to-answer time. WebGPU had the fastest generation once loaded. Measure both before selecting a backend.

Qwen3 emitted an empty `<think>` block before a valid JSON patch on both CPU calls. The soft switch suppressed the reasoning text but left markup. Both raw responses failed. Both passed the diagnostic after removing only the empty block. WebGPU refused `token_embd.weight` of type `Q6_K` (id 14) during load. The GGUF file's Q4_K_M label alone does not establish WebGPU eligibility. Check every tensor type.

**Keep Bonsai as the browser control.** Only Bonsai passed the strict test on both backends. Qwen3 1.7B Q4_K_M needs a supported GPU artifact and a validated chat template or structured-output handler before it can replace the control.

One sample per condition on a busy machine cannot establish a stable speed ranking. Background load was uncontrolled and some browser sessions overlapped. Repeat on a quiet host, compare matched loads, and vary the final instruction while preserving a realistic Agent World prefix. Include a cache-disabled control, negative cases, schema-valid tool dispatch, actual edit verification and end-to-end latency before selecting a default.

## Inputs

- Windows, AMD Ryzen 7 7735HS with Radeon Graphics. Chromium 159.0.8154.6. Cross-origin isolation enabled.
- Vendored BFI Web 2026.12.35 at `a094dd95068a523ef76f4e4de5bd066efb5dc4ae`. Existing WebContainers build from the checkout at `c347084`, without independently attesting the build against that revision.
- `Bonsai-1.7B-Q1_0.gguf`, 248,302,272 bytes. SHA-256 `3d7c6c90dd98717a203adb22d5eacd2581850e40aa5327e144b97766cae5f7e3`.
- `Qwen3-1.7B-Q4_K_M.gguf`, 1,107,409,472 bytes. SHA-256 `b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897`.
