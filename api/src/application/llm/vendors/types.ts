/**
 * Multi-vendor LLM gateway — type system, error classes, and shared transport.
 *
 * A `VendorModule` is the canonical extension point: each provider (OpenRouter,
 * Cerebras, Ollama, …) ships exactly one of these and the registry derives
 * everything else (catalog, tier classification, cross-vendor cascade).
 *
 * Adding a new vendor:
 *   1. Add the literal id to `VendorId`            (types/module.ts).
 *   2. Add a `<NAME>_API_KEY` field to `VendorEnv`  (types/vendorEnv.ts).
 *   3. Implement a `VendorModule` and register it in `vendors/registry.ts`.
 *
 * This file is the public BARREL; each responsibility lives in `./types/`:
 *   module       — VendorId, VendorModule, catalog entry shapes
 *   vendorEnv    — the bindings vendors read
 *   call         — call params/result, usage normalisation, response parsers
 *   errors       — the error classes that drive the cascade + status sets
 *   diagnostics  — redacted evidence about a failed upstream call
 *   classifiers  — failed-body classifiers and the shared 4xx throw
 *   transport    — per-call timeout / abort / network classification
 *   execute      — OpenAI-compatible body builder and the shared HTTP transports
 *   chatVendorCalls — a vendor's `call`/`callStream` pair over those transports
 */

export * from './types/module';
export * from './types/vendorEnv';
export * from './types/call';
export * from './types/errors';
export * from './types/diagnostics';
export * from './types/classifiers';
export * from './types/transport';
export * from './types/execute';
export * from './types/chatVendorCalls';
export * from './types/promptCacheKey';
