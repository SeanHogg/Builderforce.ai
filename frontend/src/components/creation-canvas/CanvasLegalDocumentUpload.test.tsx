import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasLegalDocumentUpload } from './CanvasLegalDocumentUpload';
import type { CreationNodeData } from './types';

describe('CanvasLegalDocumentUpload', () => {
  it('regression: one byte format everywhere (2026-12-16) — the current file size reads through the shared formatter', () => {
    render(<CanvasLegalDocumentUpload objectId="o1" data={{ artifactId: 'a1', byteSize: 3 * 1024 * 1024 } as CreationNodeData} />);
    expect(screen.getByText(/creationCanvas\.legalUpload\.currentFile/)).toHaveTextContent('3.0 MB');
  });
});
