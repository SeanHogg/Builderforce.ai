/**
 * The browser LoRA artifact: a PEFT-compatible safetensors adapter (through the
 * ONE shared codec, `tensorsToSafetensors` in the memory engine) plus the
 * merged Evermind runtime package the publish route loads.
 */

import {
  BPETokenizer,
  EvermindLM,
  EvermindLMLoRA,
  EvermindModelPackage,
  tokenizerJson,
  tensorsToSafetensors,
} from '@seanhogg/builderforce-memory-engine';
import type { BrowserLoRAArtifact, BrowserMergedArtifact, TrainingParams } from './protocol';

/** The module the browser adapter targets — the tied token embedding. */
export const LORA_TARGET_MODULE = 'embed_tokens';

function safeModelName(modelId: string): string {
  return modelId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Convert a real LoRA adapter to the PEFT-compatible safetensors container. */
export function exportLoRASafetensors(
  lora: EvermindLMLoRA,
  modelId: string,
  targetModule = LORA_TARGET_MODULE,
  fp16 = true,
): Uint8Array {
  const { adapter } = lora;
  return tensorsToSafetensors([
    {
      name: `base_model.model.${targetModule}.lora_A.weight`,
      shape: [adapter.rank, adapter.cols],
      data: adapter.A,
    },
    {
      name: `base_model.model.${targetModule}.lora_B.weight`,
      shape: [adapter.rows, adapter.rank],
      data: adapter.B,
    },
  ], {
    fp16,
    metadata: {
      format: 'pt',
      peft_type: 'LORA',
      base_model_name_or_path: modelId,
      target_modules: targetModule,
      rank: String(adapter.rank),
      alpha: String(adapter.alpha),
      builderforce_format: 'evermind-lora-v1',
    },
  });
}

/** A base model and the tokenizer it was trained with must agree on the vocabulary — every trainer and importer checks this ONE way. */
export function assertPairedBase(tokenizer: BPETokenizer, model: EvermindLM): void {
  if (model.config.vocabSize !== tokenizer.vocabSize) {
    throw new Error(`Tokenizer vocabulary (${tokenizer.vocabSize}) does not match base model (${model.config.vocabSize}).`);
  }
}

export interface ArtifactInputs {
  lora: EvermindLMLoRA;
  model: EvermindLM;
  tokenizer: BPETokenizer;
  modelId: string;
  params: TrainingParams;
  sequenceCount: number;
  /** The package card's training summary; default: sequences, epochs and rank from `params`. */
  trainingSummary?: string;
}

interface RuntimePackageCard {
  description: string;
  trainingSummary: string;
  tags: string[];
}

/**
 * The ONE packaging of a trained Evermind into the runtime `.evermind` package plus its
 * portable tokenizer — every rung (adapter merge, CPT, full) goes through here.
 */
function packageEvermindRuntime(model: EvermindLM, tokenizer: BPETokenizer, modelId: string, params: TrainingParams, card: RuntimePackageCard) {
  const evermindPackage = EvermindModelPackage.fromLM(model, {
    tokenizer,
    name: modelId,
    version: `1.0.${Date.now()}`,
    fp16: params.precision === 'float16',
    createdAt: new Date().toISOString(),
    card,
  }).toBlob();
  const portableTokenizer = tokenizerJson(tokenizer) as { model?: { vocab?: Record<string, number>; merges?: string[] } };
  if (!portableTokenizer.model?.vocab || !portableTokenizer.model.merges) throw new Error('Could not package the trained tokenizer.');
  return { evermindPackage, tokenizer: { vocab: portableTokenizer.model.vocab, merges: portableTokenizer.model.merges } };
}

/** Package a trained adapter. `lora.adapter` must hold the final A/B values. */
export function packageBrowserLoRAArtifact({ lora, model, tokenizer, modelId, params, sequenceCount, trainingSummary }: ArtifactInputs): BrowserLoRAArtifact {
  const bytes = exportLoRASafetensors(lora, modelId, LORA_TARGET_MODULE, params.precision === 'float16');
  const footprint = lora.footprint();
  const filename = `${safeModelName(modelId)}-adapter.safetensors`;
  const mergedModel = new EvermindLM(model.config);
  mergedModel.loadWeights(lora.merge({ fp16: false }));
  const runtime = packageEvermindRuntime(mergedModel, tokenizer, modelId, params, {
    description: `Browser-trained LoRA merge for ${modelId}`,
    trainingSummary: trainingSummary ?? `${sequenceCount} sequences, ${params.epochs} epochs, rank ${params.loraConfig.rank}`,
    tags: ['builderforce', 'browser-lora', 'evermind'],
  });
  return {
    rung: 'lora',
    bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    filename,
    format: 'safetensors',
    ...runtime,
    ...footprint,
  };
}

export interface MergedArtifactInputs {
  /** The model holding its TRAINED weights (every parameter was trainable). */
  model: EvermindLM;
  tokenizer: BPETokenizer;
  modelId: string;
  params: TrainingParams;
  sequenceCount: number;
  rung: BrowserMergedArtifact['rung'];
}

/** Package an all-weights rung: no adapter exists, so the artifact is the `.evermind` package alone. */
export function packageBrowserMergedArtifact({ model, tokenizer, modelId, params, sequenceCount, rung }: MergedArtifactInputs): BrowserMergedArtifact {
  const totalParams = model.parameters().reduce((sum, p) => sum + p.data.length, 0);
  const runtime = packageEvermindRuntime(model, tokenizer, modelId, params, {
    description: rung === 'cpt' ? `Browser continued pre-training of ${modelId}` : `Browser full fine-tune of ${modelId}`,
    trainingSummary: `${sequenceCount} sequences, ${params.epochs} epochs, all ${totalParams} parameters trained`,
    tags: ['builderforce', `browser-${rung}`, 'evermind'],
  });
  return {
    rung,
    filename: `${safeModelName(modelId)}-${rung}.evermind`,
    format: 'evermind',
    trainableParams: totalParams,
    baseParams: totalParams,
    ...runtime,
  };
}
