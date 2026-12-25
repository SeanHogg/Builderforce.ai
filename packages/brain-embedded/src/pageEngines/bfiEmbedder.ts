/**
 * The ONE host adapter for `bfi`'s embedding call: the model's own hidden states, by the
 * recipe in the engine (`bfi_models::embed`: the tokens + the end token, the LAST token's
 * state after the output norm, L2-normalised), served from the same file store the chat
 * engine reads.
 *
 * It is the embedding twin of `bfiEngine.ts` and takes the same injected `loadBfi` — the
 * native addon (`@seanhogg/bfi-node`) in the editor and the agent runtime, the wasm
 * (`@seanhogg/bfi-web`) in a page — so every host embeds through the same engine call and
 * reads the recipe and the width back from the engine, never from a constant of its own.
 *
 * The model is named by the caller: memory's declared embedder chain
 * (`EMBEDDER_CHAIN`) says which one, and the local-inference catalog's row for that id
 * says where its weights are and what its attention shape is. Nothing here spells a model.
 *
 * It needs the CPU backend: the GPU-resident engine reads back logits only. So it owns an
 * engine of its own (`create({ backend: 'cpu' })`) and never evicts a chat model from the
 * chat engine's GPU. Calls are serialized (an engine runs one command at a time), and a
 * wasm trap or a lost device drops the engine so the next call starts a fresh one.
 */

import { formatLocalModelRef, localCatalogModel, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { createWithinLimit } from './bfiCreate';
import { cancellable } from './bfiStreams';
import type { BfiModule } from './bfiEngine';
import { reportPageEngineFailure } from './engineFailure';
import { createEngineQueue } from './engineQueue';
import type { HfModelStore } from './hfModelStore';
import { isWasmTrap } from './remote/engineWorker';
import { errorMessage } from './types';

/** The longest input the engine embeds, in tokens (Rust `bfi_engine::embed::MAX_INPUT_TOKENS`). */
export const BFI_EMBED_MAX_TOKENS = 1024;
/** Texts per engine call. A CPU embed is slow per text; a small batch keeps an abort prompt. */
export const BFI_EMBED_BATCH = 8;

/** What the engine's `embed` answers (`BfiEmbeddingsResult`), as this adapter returns it. */
export interface BfiEmbedding {
  vectors: Float32Array[];
  /** The model's width, read from its weights by the engine. */
  dimensions: number;
  /** The recipe the engine reports: `last-token` pooling, `revision` `r1`. */
  pooling: string;
  normalised: boolean;
  revision: string;
}

export interface BfiEmbedEngine {
  load(
    chunks: ReadableStream<Uint8Array>,
    totalBytes: number,
    onProgress?: (loaded: number, total: number) => void,
    options?: { kvBudgetBytes?: number; prefixCacheBudgetBytes?: number },
  ): Promise<unknown>;
  /** Absent on an addon built before `embed` existed. */
  embed?(requestJson: string, signal?: AbortSignal): Promise<string>;
  unload(): void;
  dispose?(): void;
}

export interface BfiEmbedderOptions {
  /** Loads the host's `bfi` module (the same function `createBfiEngine` takes). */
  loadBfi: () => Promise<BfiModule>;
  store: Pick<HfModelStore, 'status' | 'open'>;
  /** The model's id in the local-inference catalog (`bonsai-4b-q1_0`), from the declared chain. */
  model: string;
  batch?: number;
  /** How long the engine may take to open (default `BFI_ENGINE_CREATE_TIMEOUT_MS`). */
  createTimeoutMs?: number;
}

export interface BfiEmbedder {
  /** Whether the model's file is in the store. Never loads anything. */
  downloaded(): Promise<boolean>;
  /** Embed `texts`, loading the model on first use. Rejects `aborted` on `signal`. */
  embed(texts: readonly string[], signal?: AbortSignal): Promise<BfiEmbedding>;
  /** Free the engine. The next `embed` loads again. */
  dispose(): void;
}

interface ParsedEmbeddings {
  data: Array<{ index: number; embedding: number[] }>;
  bfi: { dimensions: number; pooling: string; normalised: boolean; revision: string };
}

/** The KV the engine must hold for one input at the cap — the load's whole KV budget. */
function embedKvBudgetBytes(row: LocalCatalogModel): number | undefined {
  const kv = row.kv;
  // K and V, f32 on the CPU backend, one row per token per layer.
  return kv ? kv.layers * kv.kvHeads * kv.headDim * 2 * 4 * (BFI_EMBED_MAX_TOKENS + 1) : undefined;
}

export function parseEmbeddings(json: string, expected: number): ParsedEmbeddings {
  const parsed = JSON.parse(json) as Partial<ParsedEmbeddings>;
  const recipe = parsed.bfi;
  if (!Array.isArray(parsed.data) || parsed.data.length !== expected || !recipe || !(recipe.dimensions > 0)) {
    throw new Error(`bfi embed: expected ${expected} vectors with a stated width`);
  }
  for (const row of parsed.data) {
    if (!Array.isArray(row.embedding) || row.embedding.length !== recipe.dimensions) {
      throw new Error(`bfi embed: a vector is not ${recipe.dimensions} wide`);
    }
  }
  return parsed as ParsedEmbeddings;
}

export function createBfiEmbedder(options: BfiEmbedderOptions): BfiEmbedder {
  const batch = Math.max(1, options.batch ?? BFI_EMBED_BATCH);
  const queue = createEngineQueue();
  let engine: Promise<BfiEmbedEngine> | undefined;

  const row = (): LocalCatalogModel => {
    const found = localCatalogModel(formatLocalModelRef('bfi', options.model));
    if (!found) throw new Error(`bfi embed: "${options.model}" is not in the local model catalog`);
    return found;
  };

  const drop = (): void => {
    const dying = engine;
    engine = undefined;
    void dying?.then((e) => {
      try {
        e.dispose?.();
      } catch (err) {
        // The engine is going away either way; the failure is reported, not swallowed.
        reportPageEngineFailure('bfi', 'unload', err);
      }
    }, () => undefined);
  };

  const ensure = (): Promise<BfiEmbedEngine> => {
    engine ??= (async () => {
      const model = row();
      if ((await options.store.status(model.ref)) !== 'ready') throw new Error('bfi embed: the embedding model is not downloaded');
      const made = (await createWithinLimit(await options.loadBfi(), 'cpu', options.createTimeoutMs)) as unknown as BfiEmbedEngine;
      if (typeof made.embed !== 'function') {
        made.dispose?.();
        throw new Error('bfi_embed_unsupported: this bfi build predates the embed call; rebuild and re-vendor the addon');
      }
      const { stream, bytes } = await options.store.open(model.ref);
      const source = cancellable(stream);
      try {
        const kvBudgetBytes = embedKvBudgetBytes(model);
        await made.load(source.stream, bytes, undefined, { prefixCacheBudgetBytes: 0, ...(kvBudgetBytes ? { kvBudgetBytes } : {}) });
      } catch (e) {
        made.dispose?.();
        throw e;
      } finally {
        source.cancel();
      }
      return made;
    })();
    // A failed start is not kept: the next call tries again.
    const started = engine;
    started.catch(() => {
      if (engine === started) engine = undefined;
    });
    return engine;
  };

  return {
    async downloaded() {
      return (await options.store.status(row().ref)) === 'ready';
    },

    async embed(texts, signal) {
      const release = await queue.acquire(signal);
      try {
        const live = await ensure();
        const vectors: Float32Array[] = [];
        let recipe: ParsedEmbeddings['bfi'] | undefined;
        for (let start = 0; start < texts.length; start += batch) {
          const slice = texts.slice(start, start + batch);
          const parsed = parseEmbeddings(await live.embed!(JSON.stringify({ input: slice }), signal), slice.length);
          if (recipe && recipe.dimensions !== parsed.bfi.dimensions) throw new Error('bfi embed: the width changed between batches');
          recipe = parsed.bfi;
          for (const item of [...parsed.data].sort((a, b) => a.index - b.index)) vectors.push(Float32Array.from(item.embedding));
        }
        if (!recipe) throw new Error('bfi embed: nothing to embed');
        return { vectors, dimensions: recipe.dimensions, pooling: recipe.pooling, normalised: recipe.normalised, revision: recipe.revision };
      } catch (e) {
        if (isWasmTrap(e) || errorMessage(e).startsWith('webgpu_unavailable')) drop();
        throw e;
      } finally {
        release();
      }
    },

    dispose: drop,
  };
}
