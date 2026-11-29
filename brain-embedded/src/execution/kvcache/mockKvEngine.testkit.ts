/**
 * A deterministic `PageEngine` with a real `kv` port, for proving the prefix cache
 * against an engine that honours the KV contract (the live engines expose none yet).
 * It "tokenizes" one token per code point of the rendered chat, streams a fixed
 * pseudo-random token stream hashed from the FULL prompt (so output never depends on how
 * much was prefilled) and counts the prompt tokens it really prefilled.
 */

import type { ChatCompletionChunk, ChatCompletionsRequest, PageEngine } from '../../pageEngines/types';
import { exactPrefixLength } from './compatibility';
import type { KvStatePort } from './types';

export const MOCK_VOCAB = [
  'the', 'quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog', 'and', 'runs',
  'through', 'forest', 'while', 'birds', 'sing', 'softly', 'in', 'morning', 'light', '.',
];

export interface MockKvEngineOptions {
  /** Tokens streamed per chat (default 6). */
  tokens?: number;
  /** Bytes one token of KV state occupies in a snapshot (default 16). */
  kvBytesPerToken?: number;
  /** Identity of the "weights" the compatibility key carries (default `w1`). */
  weightsHash?: string;
}

export interface MockKvEngine extends PageEngine {
  /** Prompt tokens prefilled so far (those restored from a KV state are not counted). */
  readonly prefilledTokens: number;
  readonly kv: KvStatePort;
}

interface ChatMessageLike {
  role?: unknown;
  content?: unknown;
}

/** The rendered chat the mock tokenizes — role-tagged, exact-prefix consistent. */
export function renderMockPrompt(body: ChatCompletionsRequest): string {
  const messages = Array.isArray(body.messages) ? (body.messages as ChatMessageLike[]) : [];
  return messages.map((m) => `<|${String(m.role)}|>\n${String(m.content)}</|${String(m.role)}|>`).join('\n') + '\n<|assistant|>\n';
}

const tokenizePrompt = (body: ChatCompletionsRequest): number[] => Array.from(renderMockPrompt(body), (ch) => ch.codePointAt(0) ?? 0);

export function createMockKvEngine(options: MockKvEngineOptions = {}): MockKvEngine {
  const count = options.tokens ?? 6;
  const kvBytesPerToken = options.kvBytesPerToken ?? 16;
  const weightsHash = options.weightsHash ?? 'w1';
  let prefilled = 0;
  /** Tokens of the most recent prompt (what `snapshot` slices). */
  let lastPrompt: readonly number[] = [];
  /** Set by `restore`, consumed by the next chat (a restore applies once). */
  let restored: readonly number[] = [];

  const kv: KvStatePort = {
    compatibility: () => ({
      modelId: 'mock/model',
      weightsHash,
      tokenizerId: 'mock-codepoint',
      positionalConfig: 'none',
      attentionConfig: 'none',
    }),
    tokenize: (body) => {
      lastPrompt = tokenizePrompt(body);
      return lastPrompt;
    },
    async snapshot(upTo) {
      const tokens = lastPrompt.slice(0, upTo);
      return { tokens, data: tokens, bytes: tokens.length * kvBytesPerToken };
    },
    async restore(state) {
      restored = state.tokens;
    },
  };

  async function* stream(body: ChatCompletionsRequest, signal?: AbortSignal): AsyncGenerator<ChatCompletionChunk> {
    const promptTokens = tokenizePrompt(body);
    lastPrompt = promptTokens;
    // A restored KV prefix is skipped, but the final prompt token is always re-evaluated
    // (the KvStatePort contract). The restore applies to this chat only.
    const reused = Math.min(exactPrefixLength(restored, promptTokens), Math.max(0, promptTokens.length - 1));
    restored = [];
    prefilled += promptTokens.length - reused;
    let hash = 0;
    const prompt = renderMockPrompt(body);
    for (let i = 0; i < prompt.length; i++) hash = (hash * 31 + prompt.charCodeAt(i)) | 0;
    for (let index = 0; index < count; index++) {
      if (signal?.aborted) return;
      hash = (hash * 1103515245 + 12345) | 0;
      yield { choices: [{ index: 0, delta: { content: MOCK_VOCAB[Math.abs(hash) % MOCK_VOCAB.length] ?? 'the' }, finish_reason: null }] };
    }
    yield { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] };
  }

  return {
    runtime: 'bfi',
    baseUrl: 'http://bfi.local',
    kv,
    get prefilledTokens() {
      return prefilled;
    },
    probe: async () => null,
    invalidate: () => {},
    chatCompletions: async (body, signal) => stream(body, signal),
  };
}
