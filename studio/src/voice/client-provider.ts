/**
 * client-provider — Option A: on-device synthesis via the studio SSM clone
 * engine (WebGPU when present, CPU fallback otherwise). $0 marginal infra — the
 * model runs on the user's GPU, nothing is billed.
 *
 * Typed against the studio engine's REAL types via `import type` only — erased
 * at build time, so importing the `/voice` entry never pulls the engine
 * (onnxruntime-web / transformers) at runtime. The engine itself is handed in.
 */

import type { SpeakerEmbedding, VoiceCloneEngine } from '../engine/voice';
import type { NarrationProvider, NarrationResult, SynthesizeRequest } from './types';

/** The one capability the provider needs from an on-device clone engine. */
export type CloneSynthesizer = Pick<VoiceCloneEngine, 'synthesize'>;

export interface ClientProviderOptions {
  /** A constructed studio clone engine (e.g. `new VoiceCloneEngine()` or
   *  `new SSMVoiceProvider().cloneEngine`). */
  engine: CloneSynthesizer;
  /** The enrolled speaker embedding for the voice being cloned. Enrol once
   *  (`engine.enroll(referencePcm)`) and persist it — it's just numbers. */
  speaker: SpeakerEmbedding;
}

export class ClientCloneProvider implements NarrationProvider {
  readonly id = 'clone-client' as const;
  private readonly engine: CloneSynthesizer;
  private readonly speaker: SpeakerEmbedding;

  constructor(opts: ClientProviderOptions) {
    this.engine = opts.engine;
    this.speaker = opts.speaker;
  }

  async isAvailable(): Promise<boolean> {
    return Boolean(this.engine) && Array.isArray(this.speaker?.data) && this.speaker.data.length > 0;
  }

  async unavailableReason(): Promise<string | null> {
    if (await this.isAvailable()) return null;
    return 'On-device clone engine or speaker embedding not provided.';
  }

  async synthesize(req: SynthesizeRequest): Promise<NarrationResult> {
    const result = await this.engine.synthesize({
      text: req.text,
      speaker: this.speaker,
      ...(req.speed !== undefined ? { speed: req.speed } : {}),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    return {
      engineId: this.id,
      cloned: true,
      pcm: result.pcm,
      sampleRate: result.sampleRate,
      durationMs: result.durationMs,
      wordTimestamps: result.wordTimestamps ?? [],
    };
  }
}
