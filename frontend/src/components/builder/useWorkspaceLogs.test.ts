import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useWorkspaceLogs } from './useWorkspaceLogs';

describe('useWorkspaceLogs', () => {
  it('regression: there is ONE terminal writer — no separate publish/Output writer', () => {
    const { result } = renderHook(() => useWorkspaceLogs());
    expect(Object.keys(result.current).sort()).toEqual(['log', 'onTerminalReady', 'writeTerminal']);
  });

  it('regression: publish-build narration lands in the terminal, after the run log, in one scrollback', () => {
    const { result } = renderHook(() => useWorkspaceLogs());
    const write = vi.fn();
    result.current.onTerminalReady(write);

    result.current.log.raw('npm run dev\r\n');
    // What `publishBuild` narrates.
    result.current.log.bannerInline('buildingForPublish');
    result.current.log.raw('npm run build…\r\n');

    const written = write.mock.calls.map(([data]) => data as string).join('');
    expect(written).toContain('npm run dev');
    expect(written).toContain('ide.runLog.buildingForPublish');
    expect(written.indexOf('npm run dev')).toBeLessThan(written.indexOf('npm run build'));
  });

  it('holds what is written before the terminal mounts and replays it on attach', () => {
    const { result } = renderHook(() => useWorkspaceLogs());
    result.current.writeTerminal('early line\r\n');
    const write = vi.fn();
    result.current.onTerminalReady(write);
    expect(write.mock.calls.map(([data]) => data as string).join('')).toContain('early line');
  });
});
