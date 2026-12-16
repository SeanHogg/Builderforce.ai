import { describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN } from '@builderforce/knowledge-graph-view';
import { hostWorldCopy } from './hostWorldCopy';

describe('VS Code world copy', () => {
  it('regression: the focused chat lead reads IN VS CODE CHAT in the VS Code host', () => {
    const copy = hostWorldCopy(AGENT_WORLD_COPY_EN);
    expect(copy.plateActiveChat).toBe('IN VS CODE CHAT');
    expect(copy.plateLead).toBe(AGENT_WORLD_COPY_EN.plateLead);
  });
});
