import { describe, expect, it, vi } from 'vitest';
import { composerOptionGroups } from './composerOptions';
import { DEFAULT_COMPOSER_LABELS } from './labels';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from '../promptOptions/types';

describe('composerOptionGroups - execution steps', () => {
  it('offers no execution-steps row until a host wires it', () => {
    const groups = composerOptionGroups({}, DEFAULT_COMPOSER_LABELS);
    expect(groups).not.toHaveProperty('executionSteps');
    expect(groups).not.toHaveProperty('onExecutionStepsChange');
  });

  it('maps the host choice onto the menu row, state and writer', () => {
    const onChange = vi.fn();
    const groups = composerOptionGroups({ executionSteps: { value: true, onChange } }, DEFAULT_COMPOSER_LABELS);
    expect(groups.executionSteps).toBe(true);
    groups.onExecutionStepsChange?.(false);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('carries an English default label for the row', () => {
    expect(DEFAULT_PROMPT_OPTIONS_LABELS.executionSteps).toBe('Show execution steps');
  });
});
