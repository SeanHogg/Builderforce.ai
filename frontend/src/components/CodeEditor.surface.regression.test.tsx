import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CodeEditor } from './CodeEditor';

// The IDE's editor must be the ONE code editor's Monaco edit (AE-G060): capture what it is handed instead of loading Monaco.
const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock('@builderforce/code-editor', () => ({
  MonacoEdit: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-editor" />; },
}));

vi.mock('@/components/ChunkErrorBoundary', () => ({ ChunkErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

describe('regression: CodeEditor is the ONE code editor\'s Monaco edit', () => {
  it('mounts MonacoEdit on the per-project model path, with the file language and the app\'s own Monaco loader', () => {
    const onChange = vi.fn();
    render(<CodeEditor filePath="src/app.ts" content="const a = 1;" onChange={onChange} modelNamespace="project-7" />);
    expect(screen.getByTestId('code-editor')).toBeTruthy();
    const props = seen.props.at(-1)!;
    expect(props).toMatchObject({ path: 'project-7/src/app.ts', text: 'const a = 1;', language: 'typescript' });
    expect(typeof props.load).toBe('function');
    // A failed chunk is the app's ChunkErrorBoundary's to heal (the editor throws it), so the editor only says it is loading.
    render(props.loading as React.ReactElement);
    expect(screen.getByText('codeEditor.loading')).toBeTruthy();
    (props.onChange as (v: string) => void)('changed');
    expect(onChange).toHaveBeenCalledWith('changed');
  });

  it('falls back to the bare path without a namespace, and draws no editor with no file open', () => {
    render(<CodeEditor filePath="package.json" content="{}" onChange={vi.fn()} />);
    expect(seen.props.at(-1)).toMatchObject({ path: 'package.json' });
    seen.props.length = 0;
    render(<CodeEditor content="" onChange={vi.fn()} />);
    expect(seen.props).toHaveLength(0);
    expect(screen.getByText('codeEditor.selectFile')).toBeTruthy();
  });
});
