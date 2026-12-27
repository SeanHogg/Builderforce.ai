'use strict';
/**
 * `@seanhogg/bfi-node` — the `BfiEngine` class of `@seanhogg/bfi-web` (Builderforce spec
 * 34 §3.1), running natively in a Node process: wgpu on Vulkan (Metal on macOS), or the
 * CPU on every core. Same contract, so a host's `bfi` page engine takes either module.
 *
 * `loadBfiNode(addonPath?)` returns `{ BfiEngine }`. The addon is the prebuilt
 * `bfi_node.<platform>-<arch>.node`; a host that copies it elsewhere (an extension's
 * `out/`) passes its path.
 */
const path = require('node:path');

/** The prebuilt addon's file name for a platform / arch. */
function addonFileName(platform = process.platform, arch = process.arch) {
  return `bfi_node.${platform}-${arch}.node`;
}

/** The addon interface this file calls: the `INTERFACE` of `src/lib.rs`. Both change together,
 *  with every change to what the addon exports. */
const INTERFACE = 2;

/** `{ BfiEngine }` over the addon at `addonPath` (default: next to this file). Throws an
 *  Error with `code` 'addon_mismatch' when that addon is from another build and has another
 *  interface. */
function loadBfiNode(addonPath) {
  const file = addonPath ?? path.join(__dirname, addonFileName());
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const native = require(file);
  const found = native.INTERFACE ?? 1;
  if (found !== INTERFACE) {
    const why = `${file} has addon interface ${found}, but index.js needs ${INTERFACE}: they are from different builds of @seanhogg/bfi-node. Install both from the same build.`;
    throw Object.assign(new Error(`engine_error: ${why}`), { code: 'addon_mismatch' });
  }
  return { BfiEngine: engineClass(native) };
}

/** An event's failure as the Error a host branches on. `trap` is the native twin of a
 *  wasm trap (the engine panicked and is poisoned): raised as a `RuntimeError`, which is
 *  what a host's trap handling keys on to start a fresh worker. */
function failure(kind, payload) {
  const error = new Error(payload);
  if (kind === 'trap') error.name = 'RuntimeError';
  return error;
}

function engineClass(native) {
  /** The probe every `support()` call made meanwhile shares, as the addon does between
   *  workers: it can wait seconds for a driver. So a call may get an answer from just before
   *  it was made, such as "supported" for a GPU lost since. */
  let probing;
  class BfiEngine {
    #engine;
    #opened;
    /** The loaded model's backend. */
    #serving;
    /** The last load, until `unload`: an answer that arrives later changes nothing. */
    #claim;

    constructor(engine, opened) {
      this.#engine = engine;
      this.#opened = opened;
    }

    /** `{ backend?: 'webgpu' | 'cpu' | 'auto' }`; `auto` = the GPU when an adapter exists;
     *  a file the GPU refuses by its header then loads on the CPU. `info.fallback` says why a
     *  model of an `auto` engine is on the CPU, also when there is no GPU. */
    static create(options) {
      return new Promise((resolve, reject) => {
        let engine;
        try {
          engine = native.createEngine(options?.backend ?? null, (kind, payload) => {
            if (kind === 'ready') resolve(new BfiEngine(engine, payload));
            else reject(failure(kind, payload));
          });
        } catch (e) {
          reject(e);
        }
      });
    }

    /** The capability record (`BfiSupport`): a wgpu adapter probe — never a device. */
    static async support() {
      probing ??= new Promise((resolve, reject) => {
        native.support((kind, payload) => (kind === 'done' ? resolve(payload) : reject(failure(kind, payload))));
      }).finally(() => {
        probing = undefined;
      });
      return JSON.parse(await probing);
    }

    /** The context `load` will serve for a shape (`BfiContextShape`). */
    static contextFor(shape) {
      return native.contextFor(JSON.stringify(shape ?? {}));
    }

    /** Where the loaded model runs, else what `create` opened. */
    get backend() {
      return this.#serving ?? this.#opened;
    }

    /** Load a GGUF the host streams; resolves with `BfiModelInfo`. `options.draftModel`
     *  (`{ chunks, totalBytes }`) streams a second GGUF right after the first, for speculative
     *  decoding; only its `totalBytes` crosses to the engine (the bytes follow on `pushChunk`).
     *  `options.loraAdapter` (`{ chunks, totalBytes, config, architecture? }`) streams the
     *  adapter's safetensors BEFORE the GGUF and merges it at load; without `chunks` it is
     *  refused (`adapter_refused:`), never dropped. */
    async load(chunks, totalBytes, onProgress, options) {
      const engine = this.#engine;
      const { draftModel, loraAdapter, ...rest } = options ?? {};
      const draft = draftModel?.chunks ? draftModel : undefined;
      if (loraAdapter && !loraAdapter.chunks) {
        throw new Error('adapter_refused: loraAdapter.chunks (adapter_model.safetensors) is required');
      }
      const wire = {
        ...rest,
        ...(draft ? { draftModel: { totalBytes: draft.totalBytes } } : {}),
        ...(loraAdapter
          ? { loraAdapter: { totalBytes: loraAdapter.totalBytes, config: loraAdapter.config, architecture: loraAdapter.architecture } }
          : {}),
      };
      const streams = [...(loraAdapter ? [loraAdapter.chunks] : []), chunks, ...(draft ? [draft.chunks] : [])];
      let settle;
      const done = new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
      const claim = {};
      // Claimed synchronously: a `busy:` (or disposed) engine throws HERE, before the
      // stream is touched — its bytes must never reach the load that is running, and
      // (as in bfi-web) the caller keeps its stream.
      engine.load(totalBytes, JSON.stringify(wire), (kind, payload) => {
        if (kind === 'progress') {
          const [loaded, total] = JSON.parse(payload);
          try {
            onProgress?.(loaded, total);
          } catch {
            // A progress callback's failure is the host's, never the load's.
          }
        } else if (kind === 'done') {
          const info = JSON.parse(payload);
          if (this.#claim === claim) this.#serving = info.backend;
          settle.resolve(info);
        } else settle.reject(failure(kind, payload));
      });
      this.#claim = claim;
      this.#serving = undefined;
      // One chunk in flight: each push settles when the engine takes it. A stream that
      // cannot be read (already locked) fails the claimed load rather than leaving it
      // waiting for a chunk that never comes.
      // The adapter's stream precedes the primary's and the draft's follows it, on the same
      // channel: each ends with `endChunks`.
      const readers = [];
      const pump = (async () => {
        for (const stream of streams) {
          let reader;
          try {
            reader = stream.getReader();
          } catch (e) {
            engine.failChunks(String(e?.message ?? e));
            return;
          }
          readers.push(reader);
          try {
            for (;;) {
              const { done: end, value } = await reader.read();
              if (end) break;
              await engine.pushChunk(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
            }
            engine.endChunks();
          } catch (e) {
            engine.failChunks(String(e?.message ?? e));
            return;
          } finally {
            reader.releaseLock();
          }
        }
      })();
      // A load that ended early (bad header, unload, trap) stops reading the streams: the
      // engine rejects the push in flight, and cancelling ends the read in flight.
      done.catch(() => readers.forEach((reader) => reader.cancel().catch(() => {})));
      try {
        return await done;
      } finally {
        await pump;
      }
    }

    /** One `chat.completions` request; `onChunk` gets each chunk JSON, resolves with the
     *  completion JSON, rejects `aborted` on `signal`. */
    chat(requestJson, onChunk, signal) {
      const engine = this.#engine;
      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => engine.abort();
        const settle = (fn, value) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          fn(value);
        };
        engine.chat(requestJson, (kind, payload) => {
          if (settled) return;
          if (kind === 'chunk') {
            try {
              onChunk(payload);
            } catch (e) {
              engine.abort();
              settle(reject, new Error(`engine_error: onChunk threw: ${e?.message ?? e}`));
            }
          } else if (kind === 'done') settle(resolve, payload);
          else settle(reject, failure(kind, payload));
        });
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) engine.abort();
      });
    }

    /** One OpenAI `embeddings` request (`{ input: string | string[] }`) → the embeddings JSON:
     *  the model's last-token hidden state, L2-normalised, with `bfi.dimensions` / `bfi.pooling`
     *  / `bfi.revision` naming the recipe. Needs a model on the CPU (`engine.backend`
     *  after the load); rejects `aborted` on `signal`. */
    embed(requestJson, signal) {
      const engine = this.#engine;
      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => engine.abort();
        const settle = (fn, value) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          fn(value);
        };
        engine.embed(requestJson, (kind, payload) => {
          if (settled) return;
          if (kind === 'done') settle(resolve, payload);
          else settle(reject, failure(kind, payload));
        });
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) engine.abort();
      });
    }

    /** Drop the model; a running chat ends `aborted`. */
    unload() {
      this.#claim = this.#serving = undefined;
      this.#engine.unload();
    }

    /** Stop the engine thread: a running chat ends `aborted` at its next step, a running
     *  load at its next chunk; the model is freed. */
    dispose() {
      this.#engine.dispose();
    }
  }
  return BfiEngine;
}

module.exports = { loadBfiNode, addonFileName };
