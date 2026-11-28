import { A as ActiveDevice, o as VideoEngineOptions, G as GenerateOptions, f as GenerateResult, m as StoryboardGenerateOptions, n as StoryboardGenerateResult, M as MambaStateSnapshot, D as DiffusionModelId, h as ModelDescriptor, C as CameraMove, P as PlannedShot, a as CharacterBible, S as ScenePlanOptions, l as Storyboard } from './types-CZ7bJ5bT.cjs';
import { BuilderforceClient } from '@seanhogg/builderforce-sdk';

/**
 * VideoEngine — public orchestrator for end-to-end client-side video generation.
 *
 * Flow (matches the user's "Brain → Artist → Output" spec, all client-side):
 *
 *   1. expandPrompt()           → Builderforce LLM gateway rewrites the short prompt
 *   2. embedPrompt()            → CLIP text encoder produces the conditioning embedding
 *   3. per-frame loop:
 *        a. sampleInitialLatent() seeded from frame index
 *        b. mamba-coherence applies state to prompt OR latent
 *        c. denoise() runs the shared LCM/SD-Turbo primitive
 *        d. pixelsToRgba() converts to displayable RGBA
 *        e. advanceState() updates the Mamba state from this frame's output
 *   4. muxFramesToVideo()       → WebCodecs encodes the frames to MP4 (WebM fallback)
 *
 * `VideoEngine.create()` is the only construction path — it probes the device,
 * downloads weights, initialises ONNX sessions, and returns null when the
 * environment cannot run the pipeline. The consumer never computes its own
 * "can this device run?" check (DRY).
 */

declare class VideoEngine {
    private readonly opts;
    private diffusion;
    private mambaState;
    readonly activeDevice: ActiveDevice;
    /** Which generation family this instance was constructed for — set once
     *  here so `generate()`/`generateStoryboard()` dispatch without
     *  re-deriving it from `MODEL_REGISTRY` on every call. */
    private readonly engineKind;
    private readonly webditBundle;
    /** Shared session budget + refinement-weight prefetch (lcm-diffusion only). */
    private readonly lcmResidency;
    /** The probed device this instance runs on (its GPUDevice runs the Mamba
     *  state advance). The refinement-pass engine is built on the same target by
     *  `lcmResidency.createEngine` — the two-pass quality chain (draft model →
     *  dispose → refinement model) is lcm-diffusion only (cross-family
     *  refinement is rejected in `create()` before either engine is built). */
    private readonly probed;
    private constructor();
    /**
     * Construct an engine bound to the host's best available hardware. Returns
     * `null` when no device path is viable — the consumer should render an
     * unsupported state rather than try to recover.
     */
    static create(options: VideoEngineOptions): Promise<VideoEngine | null>;
    /**
     * webdit-dit construction path. webdit's ORT execution is WebGPU-only (no
     * CPU/WebNN fallback exists in `@webdit/runtime`), so this probes WebGPU
     * specifically rather than `options.device ?? 'auto'`. Returns `null` (the
     * same "consumer never computes its own can-run check" contract as the
     * lcm-diffusion path) both when WebGPU is unavailable AND when the model
     * has no bundle to load yet (`available: false` / `bundleUrl: null` — the
     * expected state for all 4 webdit models until an operator uploads a real
     * bundle; see the ROADMAP entry).
     */
    private static createWebDit;
    /**
     * Generate one video clip. Per-keyframe work is sequential (keyframes depend
     * on the previous keyframe's Mamba state). With `interpolationFactor > 1`,
     * only keyframes run the diffusion denoise loop and the frames between them
     * are slerp-interpolated in latent space (one cheap VAE decode each). Returns
     * the muxed MP4 plus the updated state.
     */
    generate(args: GenerateOptions): Promise<GenerateResult>;
    private runGenerate;
    /**
     * Render a full storyboard (the Director / Shot-Planner output) into one MP4.
     * Each shot is generated as its own clip — the shot's composed prompt (shot
     * text + locked character appearances) is embedded fresh, the camera move is
     * mapped to latent motion + img2img recursion, and the Mamba state is carried
     * ACROSS shots so the SSM memory threads continuity through the whole scene.
     * When `validate` is set, each shot's first keyframe is checked by the VLM
     * frame validator (advisory — never blocks generation).
     */
    generateStoryboard(args: StoryboardGenerateOptions): Promise<StoryboardGenerateResult>;
    /** Generation marks the engine busy, so the refinement weight warm yields to it. */
    private whileBusy;
    private runStoryboard;
    /**
     * webdit-dit storyboard rendering. Each shot is generated independently via
     * `runWebDitDenoise` (no cross-shot Mamba carry — webdit's DiT models are
     * video-native and already model temporal coherence WITHIN a shot; the
     * lcm-diffusion path's cross-shot continuity mechanism, threading Mamba
     * state through `cameraMotion`/img2img recursion, is specific to that
     * per-frame pipeline and has no webdit equivalent), then every shot's
     * frames are concatenated in shot order and muxed ONCE at the end — the
     * same overall "loop shots, concat, mux once" shape as the lcm-diffusion
     * path above, just without the two-pass refinement or per-shot VLM
     * validation retry loop (out of scope here: `refinementModel` across
     * engine families is rejected in `create()`, and validation is an
     * lcm-diffusion-specific advisory feature — `validations` is always empty
     * on this path).
     */
    private generateWebDitStoryboard;
    /**
     * Render one storyboard shot, with self-healing validation retries. Generates
     * the clip, validates its first + last keyframe, and — if validation fails and
     * retries remain — re-renders with a fresh seed, keeping the highest-scoring
     * attempt. The Mamba state is snapshotted before each attempt and restored, so
     * a discarded attempt doesn't pollute cross-shot continuity; the kept
     * attempt's state is committed on return.
     */
    private renderShot;
    /**
     * Generate the frames for one clip. Keyframes (every `interpolationFactor`-th
     * output frame, with index 0 and the last index pinned) run the full denoise
     * loop; the frames between them are slerp-interpolated in latent space and
     * decoded once each. Advances `this.mambaState` per keyframe. Returns frames
     * in OUTPUT ORDER plus each frame's clean latent (for the refinement pass).
     *
     * Encapsulates the anchor-walk / img2img-recursion / camera-motion / Mamba
     * logic shared by `generate` and `generateStoryboard` — single source of
     * truth for "how one frame is made".
     */
    private produceClip;
    /**
     * Second pass over an already-produced clip through a different (usually
     * larger) model. Disposes the draft engine, loads the refinement engine, and
     * for each frame WITH a true latent re-noises it to a partial timestep and
     * finishes the denoise. Frames with a `null` latent (motion-backend tweens)
     * are carried through UNCHANGED — refining them from a stand-in latent would
     * discard their optical-flow warp. Sequential load → VRAM stays at
     * max(draft, refinement). Only safe across SD1.5-family models.
     *
     * Owns the lifecycle of the draft clip's bitmaps: refined frames replace and
     * CLOSE their drafts; carried-through frames are reused (not closed). The
     * caller must NOT close the draft clip afterwards.
     */
    private refinementPass;
    /**
     * Validate a shot through the VLM by checking its FIRST and LAST keyframe
     * (mid-shot drift is invisible to a single-frame check). Returns the merged
     * verdict: `ok` only if both ends pass, `score` is the worse of the two, and
     * issues are concatenated. Returns null when validation can't run at all (no
     * OffscreenCanvas / both calls failed) so the caller treats it as advisory.
     */
    private validateShot;
    /**
     * Validate ONE frame of a shot through the VLM. Encodes the raw RGBA to a
     * JPEG data URL (via OffscreenCanvas) and asks the gateway's vision model
     * whether it matches the shot + character bible. Advisory: any failure
     * (no OffscreenCanvas, gateway down) returns null.
     */
    private validateOneFrame;
    /** Read the current Mamba state without mutating the engine — for persistence. */
    getMambaState(): MambaStateSnapshot;
    /** Replace the Mamba state — used when resuming a session from R2 / IDB. */
    setMambaState(state: MambaStateSnapshot): void;
    /** Release ORT sessions + GPUDevice (lcm-diffusion) or unload the webdit
     *  bundle (webdit-dit) — whichever this instance holds. Idempotent. After
     *  dispose the engine cannot be reused — create a new one with
     *  VideoEngine.create. */
    dispose(): Promise<void>;
    /**
     * Non-null accessor for the lcm-diffusion engine. Every internal caller of
     * this getter (produceClip, refinementPass, renderShot, the lcm branches of
     * generate()/generateStoryboard()) is itself only reachable via the
     * lcm-diffusion branch of create()/generate() — a throw here means an
     * internal dispatch bug, not a reachable user state.
     */
    private get lcmDiffusion();
}

/**
 * The diffusion model registry — single source of truth for per-model dims,
 * timesteps, VAE scale factors, ONNX file paths and the declared ORT input
 * contracts. Pure data: no ORT, no I/O, so the frame engine, the video
 * orchestrator, the device-fit hints and the contract tests all read it
 * without pulling in a runtime.
 */

declare const MODEL_REGISTRY: Record<DiffusionModelId, ModelDescriptor>;

/**
 * Single source of truth for ONNX Runtime configuration across the host app.
 *
 * Two ONNX runtimes coexist in the browser process:
 *   - `onnxruntime-web` (raw) — owns text-encoder + UNet + VAE sessions.
 *   - `@huggingface/transformers` — bundles its own ORT instance (unused by
 *     this engine, which only uses transformers.js for pure-JS tokenization,
 *     but configured here for safety).
 *
 * Both need identical `wasm.wasmPaths` + `wasm.numThreads`. Setting them in one
 * place avoids the "configured here but not there" trap.
 *
 * The WASM files load from a CDN — they would otherwise add ~25 MiB to the
 * Cloudflare deploy (per-asset limit is 25 MiB; the JSEP variant is at the
 * limit). CRITICAL: the CDN version MUST match the installed onnxruntime-web
 * JS version, or the WASM/JS ABI mismatches and you get errors like
 * `_OrtGetInputOutputMetadata is not a function`. So the default CDN URL is
 * derived from `ort.env.versions.common` at runtime, not hardcoded.
 */
interface OnnxRuntimeConfigOptions {
    /** Override the CDN base URL for ORT WASM files. Default: jsdelivr pinned to the
     *  installed onnxruntime-web version so WASM and JS ABIs match. */
    wasmCdn?: string;
    /** Override the thread count. Default: 1 (browser COOP/COEP isolation overhead is not worth it). */
    numThreads?: number;
}
/**
 * The host app's own copy of the ORT WASM (e.g. same-origin `/ort/`). Wins over the
 * jsDelivr default, which exists only for third-party npm consumers that set no
 * base — and which a strict CSP (`script-src` without the CDN) blocks. Safe to call
 * before or after {@link configureOnnxRuntime}: if the runtime is already configured
 * the new base is applied at once. An explicit `wasmCdn` option still wins.
 */
declare function setOrtWasmBase(url: string | null): void;
/**
 * Idempotent. Safe to call from multiple modules — only the first call applies;
 * subsequent calls noop. Both bundled ORT instances share the resulting config.
 */
declare function configureOnnxRuntime(opts?: OnnxRuntimeConfigOptions): void;

/**
 * ScenePlanner — the Director / Storyboard / Character / Shot-Planner layer.
 *
 * Turns ONE high-level user request into a typed `Storyboard` the video engine
 * can execute. The feedback's pipeline:
 *
 *     User Request → Director → Storyboard → Character → Shot Planner → ...
 *
 * is implemented as two structured gateway calls that share the storyboard as
 * their memory bus:
 *
 *   1. directorPass()  — request → { treatment, characters }   (the Director +
 *                        Character Bible: tone/arc/setting + locked character
 *                        appearances for cross-shot consistency).
 *   2. shotPlannerPass()— (treatment + characters) → shots[]    (the Storyboard
 *                        + Shot Planner: each shot's diffusion prompt, camera
 *                        move, action, and frame budget).
 *
 * Both calls use the gateway's `response_format: json_schema` so the model is
 * forced to return parseable structured output (gateway-side retry on schema
 * miss). We DON'T ship a browser LLM — the gateway already runs the failover
 * cascade, same rationale as `llm-bridge.ts`.
 *
 * The reasoning LLM never paints pixels and the diffusion model never sees the
 * raw request — exactly the separation the feedback asked for.
 */

/** The canonical camera-move vocabulary. Exported so UIs (the storyboard
 *  editor) offer exactly the moves the planner + engine understand. */
declare const CAMERA_MOVES: readonly CameraMove[];
/** Parsed shape of the director call (pre-validation). */
interface DirectorOut {
    treatment: string;
    characters: CharacterBible[];
}
interface ShotPlannerOut {
    shots: PlannedShot[];
}
/**
 * Run the full two-pass planning pipeline. Returns a `Storyboard` whose shot
 * `durationFrames` are normalised to sum EXACTLY to `opts.totalFrames` (the LLM
 * is asked to hit the total but rarely lands on it precisely; the engine needs
 * an exact budget). Inject `client` in tests; production constructs its own.
 */
declare function planScene(opts: ScenePlanOptions, client?: BuilderforceClient): Promise<Storyboard>;
/** Director + Character Bible pass. */
declare function directorPass(client: BuilderforceClient, model: string, opts: ScenePlanOptions): Promise<DirectorOut>;
/** Storyboard + Shot Planner pass. */
declare function shotPlannerPass(client: BuilderforceClient, model: string, opts: ScenePlanOptions, director: DirectorOut): Promise<ShotPlannerOut>;
/**
 * Map a planned camera move to the engine's motion knobs. Camera motion in the
 * engine is a latent-space pan/tilt/zoom fed into img2img recursion, so a move
 * implies BOTH a transform AND a non-zero img2img strength (otherwise the
 * transform has no recursion path to ride on). `static` → no motion.
 *
 * dx/dy are in latent pixels (1 = 8 output px). `zoom` is a per-keyframe scale
 * factor applied about the frame centre: >1 pushes in (dolly-in), <1 pulls out
 * (dolly-out). 1.04 ≈ a 4 %/keyframe push, gentle enough that img2img can keep
 * the scene coherent while still reading as a dolly.
 */
declare function cameraMoveToMotion(move: CameraMove): {
    cameraMotion?: {
        dx: number;
        dy: number;
        zoom?: number;
    };
    imgToImgStrength: number;
};
/**
 * Compose the final diffusion prompt for a shot: the shot prompt plus the
 * locked appearance of every referenced character. Single source of truth for
 * "what text the diffusion model actually sees" so consistency can't drift
 * between the validator and the generator.
 */
declare function composeShotPrompt(shot: PlannedShot, characters: CharacterBible[]): string;
/**
 * Total FINAL frame count a storyboard renders — the sum of every shot's
 * `durationFrames`. Single source of truth for "how many frames will this
 * storyboard produce", so the editor's "N shots · M frames" label and the
 * progress bar's denominator can't drift from each other (or from the actual
 * number of `onFrame` callbacks the engine emits). In cinematic mode this — NOT
 * the single-clip `frames` input — is the real total.
 */
declare function storyboardFrameCount(storyboard: Storyboard): number;
/**
 * Force the shot frame budgets to sum to exactly `total`. The LLM's per-shot
 * counts are treated as PROPORTIONS; we rescale them and fix rounding drift on
 * the last shot so the engine gets a precise, non-zero budget per shot.
 *
 * Falls back to a single synthetic shot if the planner returned none — the
 * caller always gets an executable storyboard. `fallbackPrompt` (the user's raw
 * request) becomes that shot's diffusion prompt, so a DEGRADED plan — gateway
 * unreachable, planner returned nothing — still renders the scene the user asked
 * for instead of an empty prompt.
 */
declare function normaliseShotBudget(shots: PlannedShot[], total: number, fallbackPrompt?: string): PlannedShot[];

export { CAMERA_MOVES as C, MODEL_REGISTRY as M, type OnnxRuntimeConfigOptions as O, VideoEngine as V, composeShotPrompt as a, configureOnnxRuntime as b, cameraMoveToMotion as c, directorPass as d, shotPlannerPass as e, storyboardFrameCount as f, normaliseShotBudget as n, planScene as p, setOrtWasmBase as s };
