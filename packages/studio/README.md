# @seanhogg/builderforce-studio

> **Deferred:** video generation is deferred in the [roadmap](https://github.com/SeanHogg/Builderforce.ai/blob/main/docs/roadmap/DISPOSITIONS.md#deferred) and this package is not under active development.
>
> Headless, fully client-side AI video-generation **engine** for the browser. Runs LCM / SD-Turbo diffusion on WebGPU or WebNN, conditioned on a Mamba SSM state for frame-to-frame temporal coherence, and muxes MP4 via WebCodecs, or WebM where the browser cannot encode H.264. No React, no UI, no server GPU.

The package root is the **engine**. A ready-made React `<StudioPanel>` is the `/react` subpath, and the voice-cloning + narration client is the `/voice` subpath (both below). `react` / `react-dom` are optional peers, needed only for `/react`.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Make**: the headless client-side media engine behind Studio.

```bash
npm install @seanhogg/builderforce-studio \
  onnxruntime-web @huggingface/transformers @seanhogg/builderforce-sdk
```

## Usage

```ts
import { VideoEngine, probeDevice } from '@seanhogg/builderforce-studio';

const engine = await VideoEngine.create({
  apiKey: 'bfk_...',             // or a tenant JWT — sent as Authorization: Bearer
  model: 'lcm-dreamshaper-v7',   // | 'sd-turbo'
  device: 'auto',                // 'webnn' | 'webgpu' | 'cpu' | 'auto'
});

if (!engine) {
  // No viable device — render an unsupported state in your UI.
  return;
}

const result = await engine.generate({
  prompt: 'a fox running through autumn forest at golden hour',
  frames: 24,
  fps: 12,
  steps: 4,
  coherence: 'prompt-bias',       // | 'latent-residual'
  coherenceStrength: 0.5,
  onFrame: (idx, bitmap) => { /* live preview */ },
});

// result.blob       → MP4 Blob (WebM when the browser has no H.264 encoder)
// result.mambaState → updated MambaStateSnapshot (round-trips to IDB / R2)
// result.frames     → ImageBitmap[]
```

> `authToken` is only a prop of `StudioPanel` (React), where `apiKey` is its deprecated alias. `VideoEngine.create` takes `apiKey`.

## Architecture

```
[Short prompt]
   │  HTTPS — Builderforce LLM gateway (prompt expansion)
   ▼
[VideoEngine] ── per-frame loop ──┐
   ▼                              │  Mamba state h_t
[DiffusionEngine]                 │  feeds the next frame via
   ├─ CLIP tokenizer (transformers.js) │  prompt-bias OR latent-residual
   ├─ text-encoder / UNet / VAE (onnxruntime-web)
   └─ LCM consistency-model scheduler
   ▼                              │
[MambaCoherence] ─── advances h_t ┘
   ▼
[WebCodecsMuxer] → MP4 Blob (or WebM)
```

## Exports

`VideoEngine`, `probeDevice`, `hasWebGPUSupport`, `configureOnnxRuntime`, `MODEL_REGISTRY`, and all engine types (`MambaStateSnapshot`, `DiffusionModelId`, `GenerateOptions`, `GenerateResult`, `ProbedDevice`, …).

WASM binaries load from a CDN at runtime via `configureOnnxRuntime()` so nothing multi-MB ships in your bundle.

| Entry | What it is |
|---|---|
| `@seanhogg/builderforce-studio` | the headless engine |
| `@seanhogg/builderforce-studio/capabilities` | device probing / routing only |
| `@seanhogg/builderforce-studio/voice` | voice-cloning + narration client (no engine at runtime) |
| `@seanhogg/builderforce-studio/react` | `<StudioPanel>` and friends (needs `react`, `react-dom`) |
| `@seanhogg/builderforce-studio/styles.css` | stylesheet for the `/react` components |

### Offline models

`prepareModelOffline({ model })` downloads a diffusion model's files into the browser, and a run that was interrupted resumes where it stopped. `isModelAvailableOffline(model)` and `getModelOfflineStatus(model)` report what is stored. Only the LCM diffusion models support this.

### Scene planning

`planScene(options)` turns a short idea into a storyboard of shots, using the LLM gateway. Render it with `engine.generateStoryboard(...)`. `validateFrame` checks a generated frame for problems.

## `/react` — embeddable Studio for React

Drop `<StudioPanel>` into any app for client-side video generation. It self-gates: it probes WebGPU, then WebNN, then CPU, and renders an unsupported state when no path is viable.

```tsx
import { StudioPanel } from '@seanhogg/builderforce-studio/react';
import '@seanhogg/builderforce-studio/styles.css';

export function App() {
  return (
    <StudioPanel
      authToken={process.env.BUILDERFORCE_TOKEN!}  // bfk_* API key or tenant JWT
      defaultModel="lcm-dreamshaper-v7"
      onVideoGenerated={(blob, mambaState) => { /* play, upload, or persist */ }}
    />
  );
}
```

Inside a host that already has chrome, pass `hideHeader`, `promptValue` and `onPromptChange`. The `/react` entry also re-exports the core engine API (`VideoEngine`, `probeDevice`, `MODEL_REGISTRY`, `planScene` and related types). Offline models, frame validation and the voice engine come from the package root. Components: `StudioPanel`, `ModelPicker`, `CoherenceControls`, `VideoPreview`, `ProgressFeedback`, `QualityTierPicker`, `StoryboardEditor`; hook: `useEngineStatus`.

## `/voice` — voice cloning and narration

One seam, `resolveNarrationEngine()` (or the `VoiceClient` wrapper), turns a `voiceId` (a `studio_voice_clones.id`) plus text into audio, choosing the best available backend and degrading **honestly**:

1. **On-device clone** (`clone-client`): the SSM clone engine on WebGPU. $0 marginal infra, nothing billed. Preferred when available.
2. **Server clone** (`clone-server`): `POST /api/studio/voice-clones/:id/synthesize` on the gateway. License-checked, token-metered (`voice_clone_synthesis`), cached, persisted to `studio_voiceovers`. Works on every device.
3. **Named fallback** (`fallback`): your existing non-cloned voice. Used only when no clone path can run, and always flagged `cloned: false` with a reason, so the UI can say "Cloning unavailable, using Narrator".

The `/voice` entry has only type-level imports of the engine, so importing it never loads onnxruntime-web or transformers.

```ts
import { VoiceClient } from '@seanhogg/builderforce-studio/voice';

const voice = new VoiceClient({ apiKey: process.env.BUILDERFORCE_API_KEY! });
const result = await voice.narrate('clone_abc123', { text: 'The AI wrote this.' });
// result.engineId === 'clone-server', result.cloned === true
```

On-device (free, when WebGPU is present), pass the engine from the root entry:

```ts
import { VoiceClient } from '@seanhogg/builderforce-studio/voice';
import { VoiceCloneEngine } from '@seanhogg/builderforce-studio';

const engine = new VoiceCloneEngine();
const speaker = engine.enroll(referencePcm); // enrol once, persist the embedding
const voice = new VoiceClient({ apiKey, clientEngine: engine });
const result = await voice.narrate('clone_abc123', { text }, { speaker });
```

`getEngineUnavailableReason(providers)` is the single source of truth for "can I clone right now": the picker, the dubbing panel header and the pitch button read it instead of each recomputing availability.

## Weight caching, residency and prefetch

The session budget and the prefetch come from [`@seanhogg/builderforce-webcontainers/ml`](https://www.npmjs.com/package/@seanhogg/builderforce-webcontainers)
(only that subpath is imported — never the package root), wired in `src/engine/residency/`. It is a
build-time dev dependency: tsup bundles it into Studio's output, so consumers do not install it.

- **Weight caching** — `createIdbModelStore` (`valueFormat: 'raw'`), from [`@seanhogg/builderforce-local-inference/model-store`](../local-inference), over the same `builderforce-studio-weights`
  IndexedDB database Studio has always used. Values stay raw `ArrayBuffer`s, so weights cached by earlier
  versions keep loading without a re-download and older Studio builds still read new writes.
- **Session budget** — `createMemoryManager` accounts for every live ORT session (text encoder, UNet,
  VAE) against 0.8 × the device memory hint: the probed VRAM when the device reports it, otherwise
  `navigator.deviceMemory` (4 GiB when that is unavailable). Live sessions are never evicted; the
  refinement pass disposes the draft engine before loading the refinement model, so memory stays at
  max(draft, refinement). The budget's pressure and headroom gate the prefetch below.
- **Refinement-weight prefetch** — once the draft model is up, `createPrefetcher` warms the refinement
  model's weights into that IndexedDB store one file at a time, and only while the engine is idle:
  a warm in flight is cancelled when `generate()` / `generateStoryboard()` starts and resumes once it
  finishes, the warm pauses while the budget is pressured, and a file whose size is more than half the
  budget headroom is skipped (it downloads on demand instead). A download that cannot be persisted is
  retried once at the next idle; a second failure stops the warm. The refinement pass reads warmed
  weights from the store instead of downloading again.

Studio runs no local text LLM, so the package's KV cache, knowledge memory, inference client, adaptive
controller and learner are not used.

## Model weights (R2 proxy) — operator workflow

At runtime the engine fetches each ONNX weight file from, in order:

1. `https://api.builderforce.ai/api/studio/weights/<model>/<file>` — the R2 proxy
   (`api/src/presentation/routes/studioWeightRoutes.ts`, R2 key
   `studio-weights/<model>/<file>` in the `builderforce-uploads` bucket).
2. the HuggingFace CDN — automatic fallback.

The engine works out of the box on the HF fallback, but every cold weight load
then pays 300–800 ms of HF latency and risks HF rate limits. Populate R2 once so
the proxy serves first-party, immutable, edge-cached weights:

```bash
# From the api worker directory (so the bucket binding resolves), with wrangler
# authenticated. Downloads the canonical files from HF and pushes them to R2:
node ../packages/studio/scripts/upload-studio-weights.mjs --remote

# One model from an already-downloaded export dir (<dir>/<model>/<file>):
node ../packages/studio/scripts/upload-studio-weights.mjs --model lcm-dreamshaper-v7 --from ./weights --remote

# See exactly what would run without touching anything:
node ../packages/studio/scripts/upload-studio-weights.mjs --dry-run
```

The script's manifest mirrors `MODEL_REGISTRY` in
[`src/engine/diffusion-models.ts`](src/engine/diffusion-models.ts) — when you add
a model or change a weight path there, update
[`scripts/upload-studio-weights.mjs`](scripts/upload-studio-weights.mjs) too, or
the new model stays on the HF fallback. Run `--help` for all flags.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.
