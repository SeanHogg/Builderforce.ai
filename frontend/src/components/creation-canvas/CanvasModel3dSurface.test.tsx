// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const tokens: { current: null | Record<string, string> } = { current: null };
vi.mock('@builderforce/stage3d/stage', () => ({ useStageTokens: () => tokens.current }));
vi.mock('./CanvasFullscreenAction', () => ({ CanvasFullscreenAction: () => null }));
vi.mock('./CanvasObjectSurface', () => ({ CanvasObjectSurface: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('./model3d/Model3dExportRow', () => ({ Model3dExportRow: () => null }));
vi.mock('./model3d/Model3dParts', () => ({ Model3dParts: () => null }));
vi.mock('./model3d/useModel3dEditor', () => ({
  useModel3dEditor: () => ({ state: { entities: [] }, editable: true, selection: [], setSelection: vi.fn(), actions: {}, exporter: { status: 'idle', run: vi.fn() }, approximated: false }),
}));
const viewportColors: unknown[] = [];
vi.mock('./model3d/Model3dViewport', () => ({
  Model3dViewport: ({ colors }: { colors: unknown }) => { viewportColors.push(colors); return <div data-testid="viewport" />; },
}));

import { CanvasModel3dSurface } from './CanvasModel3dSurface';

beforeEach(() => { tokens.current = null; viewportColors.length = 0; });

describe('CanvasModel3dSurface — stage colours', () => {
  it('regression: nothing is drawn with placeholder colours before the stage tokens resolve', () => {
    render(<CanvasModel3dSurface data={{ title: 'Part' } as never} onExit={vi.fn()} />);
    expect(screen.queryByTestId('viewport')).toBeNull();
    expect(viewportColors).toEqual([]);
  });

  it('regression: the viewport mounts with exactly the resolved token colours (no literal gray fallback)', () => {
    tokens.current = { bg: '#111', grid: '#222', gridSection: '#333', envelope: '#444', accent: '#555' };
    render(<CanvasModel3dSurface data={{ title: 'Part' } as never} onExit={vi.fn()} />);
    expect(screen.getByTestId('viewport')).toBeInTheDocument();
    expect(viewportColors.at(-1)).toEqual({ background: '#111', grid: '#222', gridSection: '#333', envelope: '#444', accent: '#555' });
  });
});
