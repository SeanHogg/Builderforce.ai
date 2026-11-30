import { D as DiffusionModelId, W as WeightSource, V as ValidateFrameOptions, F as FrameValidation } from './types-CZ7bJ5bT.cjs';
export { A as ActiveDevice, C as CameraMove, a as CharacterBible, b as CoherenceMode, c as DeviceTarget, d as FrameIssueKind, e as FrameValidationIssue, G as GenerateOptions, f as GenerateResult, I as InterpolationBackend, L as LcmModelDescriptor, g as LcmModelId, M as MambaStateSnapshot, h as ModelDescriptor, O as OnnxFile, i as OrtInputSpec, j as OrtTensorDtype, P as PlannedShot, Q as QualityMode, S as ScenePlanOptions, k as ShotValidation, l as Storyboard, m as StoryboardGenerateOptions, n as StoryboardGenerateResult, o as VideoEngineOptions, p as WebDitModelDescriptor, q as WebDitModelId } from './types-CZ7bJ5bT.cjs';
export { C as CAMERA_MOVES, M as MODEL_REGISTRY, O as OnnxRuntimeConfigOptions, V as VideoEngine, c as cameraMoveToMotion, a as composeShotPrompt, b as configureOnnxRuntime, d as directorPass, n as normaliseShotBudget, p as planScene, s as setOrtWasmBase, e as shotPlannerPass, f as storyboardFrameCount } from './scene-planner-Ddo3fbiC.cjs';
export { ProbedDevice, probeDevice } from './capabilities.cjs';
import { BuilderforceClient } from '@seanhogg/builderforce-sdk';
import { P as PcmAudio, S as SpeakerEncoderOptions, a as SpeakerEmbedding, N as NeuralCodecOptions, C as CodecTokens, W as WordTimestamp, A as AcousticModelOptions, V as VoiceProvider, b as VoiceCloneEngineOptions, c as VoiceCloneEngine, d as SynthesizeOptions, e as CloneSynthesisResult } from './voice-clone-engine-COn9pYTQ.cjs';
export { f as VoiceProviderId } from './voice-clone-engine-COn9pYTQ.cjs';
export { hasWebGpu as hasWebGPUSupport } from '@seanhogg/builderforce-memory-engine/device';

/**
 * Make a model available offline — download every file the model needs into
 * the existing IndexedDB weight store, then the engine runs with no network.
 *
 * What "available" means: every ONNX file of the model AND both tokenizer
 * files are in the store. The weights are the very entries `getOrFetchWeight`
 * reads on a normal load (same keys), so a model the user already ran is
 * already most of the way there; only the tokenizer is extra.
 *
 * A tiny raw-bytes manifest (`offline/<model>/manifest.json`, same store, same
 * raw-ArrayBuffer format) remembers the sizes so the UI can show "1.9 GB
 * stored" without reading multi-GB values back.
 */

interface OfflineProgress {
    /** Bytes stored so far across all files (including files already stored, when their size is known). */
    loadedBytes: number;
    /** Total bytes when every file's size is known, else null. */
    totalBytes: number | null;
    /** The file currently downloading. */
    file: string;
    /** 1-based index of the current file, and how many there are (a fallback for a percentage). */
    fileIndex: number;
    fileCount: number;
}
interface PrepareModelOfflineOptions {
    model: DiffusionModelId;
    /** Builderforce API origin (the r2-proxy weights base is derived from it). */
    baseUrl?: string;
    /** Bearer token for the authenticated r2-proxy. */
    authToken: string;
    weightSources?: WeightSource[];
    onProgress?: (progress: OfflineProgress) => void;
    signal?: AbortSignal;
}
interface ModelOfflineStatus {
    available: boolean;
    /** Bytes the model occupies offline, when known (null for a model stored before this feature, or not stored). */
    sizeBytes: number | null;
}
/** Whether `model` (weights + tokenizer) is in the store, and how big it is. */
declare function getModelOfflineStatus(model: DiffusionModelId): Promise<ModelOfflineStatus>;
/** Whether `model` can start with no network (weights AND tokenizer stored). */
declare function isModelAvailableOffline(model: DiffusionModelId): Promise<boolean>;
/**
 * Download everything `model` needs into the weight store. Files already stored
 * are skipped, so a cancelled or failed run resumes where it stopped. Rejects
 * with an `AbortError` when `signal` aborts.
 */
declare function prepareModelOffline(opts: PrepareModelOfflineOptions): Promise<void>;

/**
 * FrameValidator — the VLM ("Frame Validator") layer.
 *
 * After a frame is generated, send it to a VISION-capable gateway model and ask
 * whether it matches the shot description + character bible. This is the
 * feedback's consistency/continuity check: catch character drift (wrong hair,
 * wardrobe), prompt mismatch, and obvious diffusion artifacts before they ship
 * in the final clip.
 *
 * No second runtime: the Builderforce gateway accepts OpenAI-style `image_url`
 * content blocks (data URIs), so we pass the decoded frame as a `data:image/...`
 * URL alongside the question — exactly like a multimodal chat turn. Same
 * gateway-failover + budget story as prompt expansion and scene planning.
 *
 * The model is asked for a structured verdict (json_schema) so we get a numeric
 * score + typed issues, not prose. `ok` is derived from the score vs a
 * threshold so the caller has one boolean to gate on.
 */

/**
 * Validate one frame against its shot. Returns a verdict with `ok` derived from
 * `score >= passThreshold`. On any gateway/parse failure returns a permissive
 * `ok: true` verdict (score 1) — the validator is an ADVISORY quality gate, not
 * a hard dependency; a validator outage must not block video generation.
 * Inject `client` in tests; production constructs its own.
 */
declare function validateFrame(opts: ValidateFrameOptions, client?: BuilderforceClient): Promise<FrameValidation>;

/** Output container. */
type VideoContainer = 'mp4' | 'webm';
/** Thrown when the browser can encode neither AVC/MP4 nor VP9/VP8 WebM. */
declare class UnsupportedVideoEncodingError extends Error {
    constructor();
}
interface MuxedVideo {
    blob: Blob;
    /** `video/mp4` or `video/webm` — also set as `blob.type`. */
    mimeType: string;
    /** File extension without the dot: `mp4` or `webm`. */
    extension: string;
}
/** File extension for a video mime type produced by this muxer (defaults to mp4). */
declare function videoExtensionForMime(mimeType: string): string;

/**
 * FrameInterpolator — keyframe → in-between generation in VAE latent space.
 *
 * The expensive part of diffusion video is the UNet denoise loop, run once per
 * frame. The feedback's key insight: don't run it per frame. Generate sparse
 * KEYFRAMES with the full denoise loop, then synthesize the frames between them
 * cheaply. Here "cheaply" = spherical-linear interpolation (slerp) of the two
 * neighbouring clean latents, followed by a single VAE decode per tween.
 *
 * Why slerp and not linear (lerp): diffusion latents live on (approximately) a
 * hypersphere — they're high-dimensional near-unit-norm Gaussian-ish vectors.
 * Linear interpolation cuts a chord through the sphere, shrinking the norm at
 * the midpoint (||0.5a + 0.5b|| < 1), which decodes to a washed-out, low-
 * contrast tween. Slerp walks the great-circle arc, preserving norm, so the
 * tween decodes at the same fidelity as its keyframes. This is the same reason
 * latent-space image-morph demos use slerp.
 *
 * This module is pure (no ORT, no network) so it is fully unit-tested. The VAE
 * decode of each interpolated latent is the engine's job (DiffusionEngine.
 * decodeLatent) — keeping the math here separable from the GPU work.
 *
 * A true optical-flow interpolator (RIFE / FILM) would produce physically
 * correct motion rather than latent morph; that needs a separate ONNX model +
 * session and is logged in the Consolidated Gap Register. Latent slerp ships
 * today with zero extra weights.
 */
/**
 * Spherical-linear interpolation between two equal-length vectors at fraction
 * `t` ∈ [0, 1]. `t = 0` → exactly `a`, `t = 1` → exactly `b`. Falls back to
 * linear interpolation when the two vectors are nearly collinear (the arc is
 * degenerate and slerp's `sin(theta)` denominator → 0).
 */
declare function slerp(a: Float32Array, b: Float32Array, t: number): Float32Array;
/**
 * Decide which FINAL frame indices are generated as keyframes (full denoise)
 * given the desired total and an interpolation factor. The remaining indices
 * are filled by interpolation.
 *
 * Contract:
 *   • index 0 is ALWAYS a keyframe.
 *   • the LAST index is ALWAYS a keyframe (so the clip ends on real content,
 *     not a tween extrapolated past the final keyframe).
 *   • interior keyframes are spaced ~`factor` apart.
 *
 * Examples (totalFrames, factor) → indices:
 *   (8, 2) → [0, 2, 4, 6, 7]   (every other, last pinned)
 *   (9, 4) → [0, 4, 8]
 *   (5, 1) → [0, 1, 2, 3, 4]   (factor 1 = every frame is a keyframe)
 */
declare function planKeyframeIndices(totalFrames: number, factor: number): number[];
/** A keyframe paired with the FINAL output index it occupies. */
interface Keyframe {
    /** Position in the final frame sequence (from `planKeyframeIndices`). */
    outputIndex: number;
    /** The keyframe's clean (post-denoise) latent — the slerp endpoints. */
    latent: Float32Array;
}
/** One frame slot in the fully-expanded sequence: either an existing keyframe
 *  (already decoded by the engine) or a tween latent the engine must decode. */
interface InterpolatedSlot {
    outputIndex: number;
    /** When true, `latent` is a freshly-slerped tween that needs a VAE decode.
     *  When false, this slot is a keyframe the engine already decoded. */
    isTween: boolean;
    /** Index into the ORIGINAL keyframe array — set only for keyframe slots so
     *  the engine can reuse the already-decoded pixels instead of re-decoding. */
    keyframeIndex?: number;
    /** The latent for tween slots (slerp result). Undefined for keyframe slots. */
    latent?: Float32Array;
}
/**
 * Expand a sparse keyframe list into the full ordered frame sequence, emitting
 * a slerped tween latent for every gap index. The engine then decodes only the
 * tween latents (keyframes are already decoded), assembling the final clip.
 *
 * Keyframes MUST be sorted ascending by `outputIndex` and the first must be
 * index 0. The fraction for a tween at output index `x` between keyframes at
 * `k0` and `k1` is `(x - k0) / (k1 - k0)` — evenly spaced in output time.
 */
declare function buildInterpolatedSequence(keyframes: Keyframe[]): InterpolatedSlot[];

/**
 * MotionInterpolator — motion-compensated frame interpolation (block optical
 * flow) in PIXEL space. The alternative to the latent-slerp backend.
 *
 * Latent slerp morphs one keyframe into the next; it has no notion of *motion*,
 * so a fast pan reads as a cross-dissolve. This backend instead estimates a
 * per-block motion field between two decoded keyframes, then synthesises a tween
 * by bidirectionally warping both keyframes along that motion and blending — the
 * same principle a learned model (RIFE/FILM) uses, minus the learned flow.
 *
 * The estimator is COARSE-TO-FINE with SUB-PIXEL refinement:
 *   1. a downscaled (coarse) full search captures large motion cheaply — a
 *      ±searchRadius search on a /F plane covers ±searchRadius·F full-res pixels,
 *      so fast pans that a single-level small search would miss are recovered;
 *   2. a small full-resolution search around the upscaled coarse prediction
 *      locks the integer vector precisely;
 *   3. a parabolic fit of the SAD around that minimum yields a SUB-PIXEL offset,
 *      so the warp slides smoothly instead of snapping to whole pixels.
 *
 * Pure (no ORT, no network) so it's fully unit-tested. Works on the engine's RGB
 * pixel layout: planar Float32 `[3, H, W]`, range [-1..1]. A learned RIFE/FILM
 * ONNX backend could replace `estimateBlockMotion` behind the same
 * `interpolateFrames` signature later — tracked in the Consolidated Gap Register.
 */
/** Per-block motion field: `vec[2*i]` = dx, `vec[2*i+1]` = dy for block i
 *  (row-major). Sub-pixel, so values are fractional. */
interface MotionField {
    blockSize: number;
    cols: number;
    rows: number;
    /** Interleaved sub-pixel (dx, dy) per block, in full-res pixels (A → B). */
    vec: Float32Array;
}
interface MotionOptions {
    /** Block edge in pixels. Larger = faster + smoother, less detail. Default 16. */
    blockSize?: number;
    /** Max per-axis search displacement, in COARSE-level pixels. The effective
     *  full-res reach is `searchRadius · 2^(levels-1)`. Default 8. */
    searchRadius?: number;
    /** Pyramid levels. 1 = single full-res search (no coarse stage); 3 = /4 coarse
     *  prediction then full-res refine. Default 3. */
    levels?: number;
}
/** Extract a luma (BT.601-ish) plane from planar RGB [-1..1]. Single source of
 *  truth for the "what we match motion on" decision. */
declare function luma(rgb: Float32Array, width: number, height: number): Float32Array;
/**
 * Estimate an A→B block motion field, coarse-to-fine with sub-pixel refinement.
 * Cheap relative to a full denoise; deterministic.
 */
declare function estimateBlockMotion(a: Float32Array, b: Float32Array, width: number, height: number, opts?: MotionOptions): MotionField;
/**
 * Synthesise the frame at fraction `t` ∈ (0,1) between keyframes `a` and `b`
 * using motion-compensated bidirectional warping:
 *
 *   out(x) = (1-t)·A(x − t·mv) + t·B(x + (1−t)·mv)
 *
 * where `mv` is the block's A→B displacement. At t=0 this is A, at t=1 it's B;
 * in between, the subject is sampled from where it physically was at time t, so
 * it slides rather than fades.
 */
declare function interpolateFrames(a: Float32Array, b: Float32Array, width: number, height: number, t: number, field: MotionField): Float32Array;

interface MelConfig {
    sampleRate: number;
    frameLength: number;
    hopLength: number;
    numMels: number;
}
interface MelSpectrogram {
    /** One log-mel vector (length `numMels`) per analysis frame. */
    frames: Float32Array[];
    numMels: number;
    hopLength: number;
    frameLength: number;
    sampleRate: number;
}
/** PCM waveform → log-mel spectrogram. The single entry point both the speaker
 *  encoder and the codec analysis path call. */
declare function melSpectrogram(pcm: Float32Array, overrides?: Partial<MelConfig>): MelSpectrogram;
/**
 * Mel spectrogram → PCM waveform (the vocoder inversion the acoustic model's
 * output rides through).
 *
 * This is an honest, deterministic, weight-free inversion — NOT a trained neural
 * vocoder. Steps: undo the log; map mel energies back to a linear magnitude
 * spectrum through the transposed filterbank; pair the magnitude with a
 * zero-phase spectrum; inverse-FFT each frame; overlap-add with the synthesis
 * window. It reconstructs pitch/formant structure (so a cloned timbre is
 * audibly present and round-trips in tests) but is band-limited and phase-naive
 * compared to a trained HiFi-GAN. Phase 2's training pipeline replaces this body
 * with learned vocoder weights behind the same signature — logged in the Gap
 * Register, not hidden.
 */
declare function melToWaveform(mel: MelSpectrogram): Float32Array;
/** Cosine similarity of two equal-length vectors. Shared by speaker-identity
 *  verification and codebook nearest-neighbour search. The maths is memory's
 *  `cosineSimilarity` (the owner); this only refuses mismatched lengths, because
 *  memory compares over the shorter length and an identity check must not. */
declare function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number;

/**
 * speaker-encoder (Phase 1) — reference audio ▶ a fixed-dim speaker identity
 * vector.
 *
 * This is the cheap, reusable half of the foundation: the conditioning signal
 * every later stage (the SSM acoustic model) reads to clone a voice. It is an
 * x-vector-style encoder — statistics pooling (mean + standard deviation of the
 * log-mel features across time) is exactly the pooling layer that turns a
 * variable-length utterance into a single utterance-level identity vector in the
 * x-vector / ECAPA-TDNN family. Mean captures the average spectral envelope
 * (formant/timbre fingerprint); std captures how that envelope moves (prosodic
 * texture). The pooled statistics are projected to `embeddingDim` and
 * L2-normalised so identity compares by cosine.
 *
 * Weight-free and deterministic, consistent with the rest of the studio engine
 * (see mamba-coherence's `projectState`): the projection is a fixed hashed
 * mixing matrix, not learned weights. Phase 2's training pipeline replaces the
 * projection with a trained encoder behind this exact signature; the contract
 * (mel stats → unit vector) is what downstream code depends on, not the weights.
 */

/**
 * Extract a speaker embedding from a reference sample. Empty/near-silent audio
 * yields a zero vector (every downstream conditioning step degrades to
 * "speaker-neutral" rather than throwing).
 */
declare function encodeSpeaker(reference: PcmAudio, options?: SpeakerEncoderOptions): SpeakerEmbedding;
/**
 * Verify two embeddings plausibly belong to the same speaker. Cosine ≥
 * `threshold` (default 0.75) → same voice. Used by the server publish/consent
 * gate (re-uploading must match the enrolled identity) and by tests.
 */
declare function verifySpeaker(a: SpeakerEmbedding, b: SpeakerEmbedding, threshold?: number): {
    same: boolean;
    similarity: number;
};

/**
 * neural-codec (Phase 1) — the discrete acoustic representation everything else
 * speaks.
 *
 * A Residual Vector Quantizer (RVQ) over log-mel frames: encode maps each mel
 * frame to `numQuantizers` codebook token ids by repeatedly subtracting the
 * nearest centroid and re-quantizing the residual (the EnCodec/DAC/SoundStream
 * scheme); decode sums the chosen centroids back into a mel frame and inverts it
 * to PCM through the shared vocoder in audio-frames. Discretising audio this way
 * is what lets the SSM acoustic model (Phase 2) *predict* speech as a sequence of
 * tokens — an autoregressive model over a small vocabulary — instead of
 * regressing raw samples.
 *
 * The codebooks here are deterministic, seeded placeholders (weight-free, like
 * the rest of the engine). A trained codec drops its learned codebooks in via
 * `NeuralCodecOptions.codebooks` behind the identical interface; round-trip
 * fidelity improves, call sites don't change. RVQ already gives graceful
 * degradation — fewer quantizers = coarser audio, never broken.
 */

declare class NeuralCodec {
    private readonly config;
    private readonly numQuantizers;
    private readonly codebookSize;
    /** `[quantizer][entry] = mel-dim centroid`. */
    private readonly codebooks;
    constructor(options?: NeuralCodecOptions);
    get quantizers(): number;
    get vocabSize(): number;
    get sampleRate(): number;
    /** PCM ▶ discrete tokens. */
    encode(audio: PcmAudio): CodecTokens;
    /** log-mel spectrogram ▶ discrete tokens. The acoustic model and the analysis
     *  path share this so quantisation lives in one place. */
    encodeMel(mel: MelSpectrogram): CodecTokens;
    /** Discrete tokens ▶ reconstructed log-mel spectrogram (sum of chosen
     *  centroids per frame). */
    decodeMel(codec: CodecTokens): MelSpectrogram;
    /** Discrete tokens ▶ PCM waveform (mel reconstruction → shared vocoder). */
    decode(codec: CodecTokens): PcmAudio;
}

/**
 * text-tokenizer (Phase 2) — text ▶ acoustic-model input tokens + word spans.
 *
 * A character-level tokenizer (the same grapheme-level granularity the host
 * frontend's mamba-engine uses for its character embeddings). Real TTS front-ends
 * run a grapheme-to-phoneme step here; a phonemizer drops in behind
 * `tokenizeText` without changing the acoustic model, and is tracked as a Gap
 * Register follow-up. Alongside the token ids we emit word boundaries so the
 * engine can turn predicted frame counts into `wordTimestamps` for captions.
 */
/** Vocabulary size including the reserved 0 token. */
declare const TEXT_VOCAB_SIZE: number;
interface TokenizedText {
    /** Per-character token ids (unknown chars → 0). */
    tokens: number[];
    /** Words in order, each with its [startChar, endChar) span over `tokens`. */
    words: {
        word: string;
        startChar: number;
        endChar: number;
    }[];
}
/** Normalise + tokenize. Collapses whitespace runs to single spaces so timing
 *  isn't thrown off by formatting. */
declare function tokenizeText(text: string): TokenizedText;

/**
 * ssm-acoustic-model (Phase 2) — the heart of the clone: (text tokens + speaker
 * embedding) ▶ a sequence of neural-codec tokens, generated autoregressively by
 * a selective state-space recurrence.
 *
 * This is the same architectural bet Cartesia's Sonic makes — an SSM backbone,
 * not a transformer, over discrete audio codec tokens — which is why it slots
 * onto the studio's existing Mamba substrate (mamba-coherence's `advanceState`
 * is the same `h_{t+1} = A·h_t + B·x_t` recurrence, here widened to a hidden
 * vector and conditioned on the voice). SSMs are linear-time and streaming, the
 * property that makes the $0-infra in-browser clone path viable where a
 * transformer's quadratic attention would not be.
 *
 * Conditioning is what makes it a *clone*: the speaker embedding is mixed into
 * every input step AND biases the per-quantizer output projection, so the same
 * text produces a different token stream — hence a different timbre after the
 * codec decodes it — per voice.
 *
 * The projections are deterministic seeded matrices (weight-free, like every
 * other studio engine module). With placeholder weights the output is
 * structured, voice- and text-dependent acoustic texture, not intelligible
 * speech — intelligibility is what the Phase 2 *training* run buys, dropping
 * trained matrices in behind this identical interface (`AcousticWeights`). The
 * inference architecture, shapes, conditioning, and streaming recurrence are
 * what's built here.
 */

interface AcousticGenerateResult {
    codec: CodecTokens;
    wordTimestamps: WordTimestamp[];
}
declare class SSMAcousticModel {
    private readonly cfg;
    /** Hashed character-embedding table [vocab][hiddenDim]. */
    private readonly charEmbed;
    /** Speaker-embedding → hidden projection (sign matrix), built lazily per
     *  speaker-dim so a mismatched embedding can't silently mis-multiply. */
    private speakerProj;
    /** Per-quantizer output projection: hidden → codebookSize logits. */
    private readonly outProj;
    /** SSM per-channel decay (diagonal A), stable in [0.5, 0.99). */
    private readonly decay;
    constructor(options?: AcousticModelOptions);
    /**
     * Generate codec tokens for `text` in the voice described by `speaker`.
     * `speed` (>0, default 1) scales the predicted duration: 1.5 ≈ 50 % faster.
     */
    generate(text: TokenizedText, speaker: SpeakerEmbedding, speed?: number): AcousticGenerateResult;
    /** hidden state → one token id per quantizer (argmax of speaker-biased logits). */
    private project;
    /** Project a speaker embedding to the hidden dim with a cached sign matrix. */
    private projectSpeaker;
}

/**
 * provider — the swappable clone-synthesis backend seam (PRD §3's capability
 * rename: a `clone` engine with a pluggable provider, not the hardcoded
 * `vibevoice` flag).
 *
 * The studio ships one provider: `ssm-webgpu`, the in-browser SSM engine above.
 * The npm package registers a second, `tts-server`, that calls the gateway for
 * devices without WebGPU. Both satisfy {@link VoiceProvider}; callers resolve a
 * provider through {@link resolveVoiceProvider} and never branch on the id
 * themselves — the same DRY discipline as the device-router. `resolve` is also
 * the single source of truth for the honesty/fallback contract: it returns the
 * chosen provider AND, when nothing is available, the reason to show the user
 * *before* any silent fallback.
 */

/**
 * The built-in client-side provider: runs the full Phase 1 + Phase 2 pipeline on
 * the user's device. Always "available" because the SSM recurrence has a
 * weight-free CPU fallback — WebGPU only makes it faster. ($0 marginal infra,
 * per project_nle_decision.md.)
 */
declare class SSMVoiceProvider implements VoiceProvider {
    readonly id: "ssm-webgpu";
    private readonly engine;
    constructor(options?: VoiceCloneEngineOptions);
    /** Expose the engine for enrolment (`provider.engine.enroll(...)`). */
    get cloneEngine(): VoiceCloneEngine;
    isAvailable(): Promise<boolean>;
    unavailableReason(): Promise<string | null>;
    synthesize(options: SynthesizeOptions): Promise<CloneSynthesisResult>;
}
interface ResolveProviderResult {
    /** The chosen provider, or null when none is available. */
    provider: VoiceProvider | null;
    /** Why none was available (null when one was). Surface this BEFORE falling
     *  back to a non-cloned voice — never swap silently. */
    reason: string | null;
}
/**
 * Pick the first available provider from `providers`, in preference order.
 * Prefers `ssm-webgpu` when the device has WebGPU (free + private), otherwise
 * falls through to a server provider. This is the one place "which clone backend
 * runs right now" is decided.
 */
declare function resolveVoiceProvider(providers: VoiceProvider[]): Promise<ResolveProviderResult>;

/**
 * wav — encode mono Float32 PCM to a 16-bit WAV container.
 *
 * The clone engine emits raw Float32 samples (the studio's in-memory contract);
 * consumers that need a file/Blob — download, R2 upload, <audio src> — get a
 * standard 16-bit PCM WAV here. Kept dependency-free and browser/Node-portable
 * (returns an ArrayBuffer; `encodeWavBlob` wraps it as a Blob only where the DOM
 * type exists).
 */

/** Float32 PCM [-1, 1] → 16-bit little-endian WAV bytes. */
declare function encodeWav(audio: PcmAudio): ArrayBuffer;
/** Same as {@link encodeWav} but wrapped as a `Blob` (browser/worker only). */
declare function encodeWavBlob(audio: PcmAudio): Blob;

export { type AcousticGenerateResult, AcousticModelOptions, CloneSynthesisResult, CodecTokens, DiffusionModelId, FrameValidation, type InterpolatedSlot, type Keyframe, type MelConfig, type MelSpectrogram, type ModelOfflineStatus, type MotionField, type MotionOptions, type MuxedVideo, NeuralCodec, NeuralCodecOptions, type OfflineProgress, PcmAudio, type PrepareModelOfflineOptions, type ResolveProviderResult, SSMAcousticModel, SSMVoiceProvider, SpeakerEmbedding, SpeakerEncoderOptions, SynthesizeOptions, TEXT_VOCAB_SIZE, type TokenizedText, UnsupportedVideoEncodingError, ValidateFrameOptions, type VideoContainer, VoiceCloneEngine, VoiceCloneEngineOptions, VoiceProvider, WeightSource, WordTimestamp, buildInterpolatedSequence, cosineSimilarity, encodeSpeaker, encodeWav, encodeWavBlob, estimateBlockMotion, getModelOfflineStatus, interpolateFrames, isModelAvailableOffline, luma, melSpectrogram, melToWaveform, planKeyframeIndices, prepareModelOffline, resolveVoiceProvider, slerp, tokenizeText, validateFrame, verifySpeaker, videoExtensionForMime };
