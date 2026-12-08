import { describe, expect, it } from 'vitest';
import { DEFAULT_CHAT_ERROR_LABELS } from './ChatErrorBanner';
import { chatErrorMessage } from './chatErrorMessage';

const labels = DEFAULT_CHAT_ERROR_LABELS;

describe('chatErrorMessage', () => {
  it('words a chat-only model refusing tools, never the raw sentinel', () => {
    const message = chatErrorMessage('tools_unsupported', { kind: 'model_lacks_tools' }, labels);
    expect(message).toBe(labels.modelLacksTools);
    expect(message).not.toContain('tools_unsupported');
  });

  it('keeps the server words when no verdict names the case', () => {
    expect(chatErrorMessage('boom', null, labels)).toBe('boom');
  });

  it('words a missing specific model', () => {
    expect(chatErrorMessage('no_specific_model', { kind: 'no_specific_model' }, labels)).toBe(labels.noSpecificModel);
  });

  it('regression: failover_off is worded as the remedy, not the gateway rate-limit text', () => {
    expect(chatErrorMessage('Rate limit exceeded', { kind: 'failover_off' }, labels)).toBe(labels.failoverOff);
  });

  it('names the unresponsive model', () => {
    const message = chatErrorMessage('timeout', { kind: 'model_unresponsive', model: 'x' }, labels);
    expect(message).toBe(labels.modelUnresponsive.replace('{model}', 'x'));
    expect(message).not.toContain('{model}');
  });
});
