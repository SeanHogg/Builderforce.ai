import { describe, expect, it } from 'vitest';
import type { StreamChatResult } from '../streamChatCompletion';
import { parseMessageProvenance } from '../provenance';
import { provenanceMetadata } from './turnPersistence';

const result = (extra: Partial<StreamChatResult>): StreamChatResult =>
  ({ text: 'hi', toolCalls: [], finishReason: 'stop', resolvedModel: 'qwen/qwen3-coder:free', ...extra }) as StreamChatResult;

describe('provenanceMetadata trace id', () => {
  it('regression: a reply persists the gateway trace id so the server can read its credits back', () => {
    const metadata = provenanceMetadata(result({ gateway: { failovers: [], traceId: 'llm-abc' } }));
    expect(parseMessageProvenance({ metadata })?.traceId).toBe('llm-abc');
  });

  it('carries no trace id when the gateway sent none', () => {
    const metadata = provenanceMetadata(result({}));
    expect(parseMessageProvenance({ metadata })).not.toHaveProperty('traceId');
  });
});
