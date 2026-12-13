import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CodeEditor } from './CodeEditor';

// The IDE's editor must be the ONE code surface in edit mode (AE-G060): capture what it is handed instead of loading Monaco.
const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock('@builderforce/code-editor', () => ({
  CodeSurface: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-surface" data-mode={String(props.mode)} />; },
}));

describe('regression: CodeEditor is the ONE code surface in edit mode', () => {
  it('mounts CodeSurface mode "edit" on the per-project model path, with the file language and the lazy Monaco loader', () => {
    const onChange = vi.fn();
    render(<CodeEditor filePath="src/app.ts" content="const a = 1;" onChange={onChange} modelNamespace="project-7" />);
    expect(screen.getByTestId('code-surface').getAttribute('data-mode')).toBe('edit');
    const props = seen.props.at(-1)!;
    expect(props).toMatchObject({ mode: 'edit', path: 'project-7/src/app.ts', text: 'const a = 1;', language: 'typescript' });
    expect(typeof props.loadMonaco).toBe('function');
    expect(props.labels).toMatchObject({ loading: 'codeEditor.loading', loadFailed: 'codeEditor.loadFailed', retry: 'codeEditor.retry' });
    (props.onChange as (v: string) => void)('changed');
    expect(onChange).toHaveBeenCalledWith('changed');
  });

  it('falls back to the bare path without a namespace, and draws no surface with no file open', () => {
    render(<CodeEditor filePath="package.json" content="{}" onChange={vi.fn()} />);
    expect(seen.props.at(-1)).toMatchObject({ path: 'package.json' });
    seen.props.length = 0;
    render(<CodeEditor content="" onChange={vi.fn()} />);
    expect(seen.props).toHaveLength(0);
    expect(screen.getByText('codeEditor.selectFile')).toBeTruthy();
  });
});
