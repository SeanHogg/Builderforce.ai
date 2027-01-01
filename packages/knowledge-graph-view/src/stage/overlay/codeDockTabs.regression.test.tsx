// @vitest-environment jsdom
/** The code pane's file tabs answer the arrow keys. Going home closes the file opened across, so a key only moves focus. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { SourceReader, SymbolRecord } from '../../types';
import { codeTargetOf, fileTargetOf } from '../drill/codeText';
import { useCodeReading } from '../drill/useCodeReading';
import { CodeDock } from './CodeDock';

const records: SymbolRecord[] = [{ ref: 'src:sys::order.ts#place', name: 'place', kind: 'function', parent: 'src:sys::order.ts', line: 1, exported: true }];
const reader: SourceReader = async () => ({ startLine: 1, lines: ['// line 1'], truncated: false });
const home = fileTargetOf(codeTargetOf('src:sys::order.ts#place', records)!);
const across = { ...home, path: 'src/pay.ts' };

function Pane({ onHomeTab }: { onHomeTab: () => void }) {
    const reading = useCodeReading({ path: across.path, records, method: null, scrollLine: undefined, pick: null, onFocusSymbol: undefined });
    return <CodeDock target={across} name="place" reader={reader} labels={L} records={records} reading={reading} onDrill={vi.fn()} onClose={vi.fn()}
        files={{ home: home.path, across: across.path }} onHomeTab={onHomeTab} />;
}

it('regression: an arrow key moves between the file tabs, and only a press goes home', async () => {
    const onHomeTab = vi.fn();
    render(<Pane onHomeTab={onHomeTab} />);
    await screen.findByText('// line 1');
    const [back, shown] = within(screen.getByRole('tablist', { name: L.surface.code.tabsAria })).getAllByRole('tab');
    expect([back!.tabIndex, shown!.tabIndex]).toEqual([-1, 0]);
    shown!.focus();
    fireEvent.keyDown(shown!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(back);
    expect(onHomeTab).not.toHaveBeenCalled();
    fireEvent.click(back!);
    expect(onHomeTab).toHaveBeenCalledTimes(1);
});
