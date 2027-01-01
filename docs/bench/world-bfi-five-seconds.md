# Agent World five-second response measurements

1 January 2027 • [Execution spec](../specs/web-local-execution.md) • [Initial 93 observations](world-bfi-five-seconds.csv) • [Browser setup](world-bfi-local.md) • [Follow-up prefix and idle tests](world-bfi-prefix.md)

**The five-second target is met for a warmed compact WebGPU fixture. Full Agent World latency remains unverified.** The production prompt builder gave first content within five seconds on five of five worker calls. Four completed within the same deadline. CPU and cold starts missed.

## Changes in the application

After 180 ms of focus on the Agent World Ask textarea in Auto, check for a cached Bonsai 1.7B Q1_0 pack. Skip hidden tabs, active turns, Specific mode and ambiguous model choices. Load only in an idle worker with no resident model. A WebGPU worker can compile the generation path with a single synthetic token. No user content is used, no provider is called and no weights are downloaded. A real turn cancels the synthetic step. The weight load itself cannot be interrupted and can still delay an immediate submission.

On-device JSON tasks use an example for closed records consisting solely of required, unconstrained string fields. Other schemas retain their full instructions. For object tasks the BFI page completion requests JSON-constrained decoding. The application still validates the returned value against the schema. Ordinary chat and tool calls retain their own formats.

## Results

Real Bonsai generation in Chromium on AMD Ryzen 7 7735HS with integrated RDNA 2 graphics. Times are seconds from the worker's chat call. Median here uses the nearest-rank convention. The ten inputs change the requested color on each call. All calls share a task template and can benefit from prefix caching. Each batch starts with a new engine. The CSV repeats setup costs for reference, charged once per batch.

| Variant | First content median / worst | Complete median / worst | Valid | Valid under 5 s |
| --- | ---: | ---: | ---: | ---: |
| Original prompt, one-token greeting warmup | 2.619 / 3.354 | 5.368 / 6.418 | 10/10 | 0/10 |
| Compact JSON, load only | 1.371 / 5.096 | 2.924 / 6.816 | 10/10 | 9/10 |
| Compact JSON, GPU warmup | 1.372 / 2.865 | 3.029 / 4.424 | 10/10 | 10/10 |
| Same, deadline enforced | 1.324 / 2.864 | 2.832 / 4.361 | 10/10 | 10/10 |
| Production JSON prompt builder, GPU warmup | 1.479 / 4.934 | 3.709 / 7.068 | 5/5 | 4/5 |
| Compact JSON, four CPU threads, warmup | 6.135 / 18.211 | 8.391 / 22.934 | 3/3 | 0/3 |

The compact deadline run spent 0.506 s initializing, 6.200 s loading and 3.901 s priming before the first measured request. With no overlap the first result would take 14.968 s. The production prompt builder used 45 input tokens. Its first call reused one token and subsequent calls reused 34. A first content delta containing just an opening brace is not a usable edit. The typed API can also buffer the complete result before returning. The worker measurements exclude composition, queueing, delivery, tool execution and WebContainers verification.

Exploratory failures are retained. A compact prompt without a JSON constraint produced a fenced answer. A shorter ambiguous template yielded only three valid edits out of ten. An intermediate instruction with a literal schema prompted five schema echoes. The final typed example preserved all five values. These are tuning data on one task, not independent general quality evidence. Concurrent builds affected machine load.

## Reproduce

The shared package build and browser distribution checks passed. Focused tests passed for the worker and page engines (49), composer prewarm (5), local transport and on-device tasks (39, with all 15 task tests repeated after the final prompt change), benchmark verifier (3) and composer contributions (10). To keep the package compatible with ES2022, the existing registration loop now records the last agent list instead of using `findLast`. A separate TypeScript 7 check still reported four errors in `creation-canvas-contract/src/objectFootprint.ts`. Against `7e807add4` the highest function complexity across the 13 measured production files stayed at 31. Total complexity increased from 432 to 496. This comparison includes concurrent composer edits.

Follow the browser setup above. From Builderforce.ai run the following with a Node version supporting TypeScript stripping for the typed fixture. The last two commands are expected to flag missed deadlines on this hardware.

```powershell
node --test scripts/bench-world-bfi.test.mjs
node scripts/bench-world-bfi.mjs bonsai webgpu 1 10 --fresh --prime
node scripts/bench-world-bfi.mjs bonsai webgpu 1 10 --fresh --compact --json --prime --under-5s
node scripts/bench-world-bfi.mjs bonsai webgpu 1 5 --fresh --typed --prime --under-5s
node scripts/bench-world-bfi.mjs bonsai cpu 4 3 --fresh --compact --json --prime --under-5s
```

The CPU warmup is a measurement control. The app primes only WebGPU. The typed check imports the actual prompt builder and passes its messages to the streaming BFI probe. It does not run the entire application. Before advertising the target, measure from composer submission through rendering with a cold cache, immediate submit, longer prompts, tools, code edits and real cancellation. Keep local and Free timings separate.
