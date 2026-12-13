import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/i18n/messages/en.json';
import { CodeEditor } from './CodeEditor';

vi.unmock('next-intl');

// The editor throws a chunk-load failure; the REAL ChunkErrorBoundary catches it. Recovery (a hard reload) is stubbed out.
vi.mock('@builderforce/code-editor', () => ({
  MonacoEdit: () => { throw Object.assign(new Error('Loading chunk 466 failed'), { name: 'ChunkLoadError' }); },
}));
vi.mock('@/lib/chunkErrorRecovery', () => ({
  isChunkLoadError: () => true,
  chunkRecoveryAlreadyAttempted: () => false,
  recoverFromChunkError: vi.fn(),
  reportAndRecoverFromChunkCrash: vi.fn(),
}));

describe('regression: CodeEditor chunk failure renders the compact fallback', () => {
  it('shows the in-pane compact fallback (a span, not the full-page title/body) when the chunk fails to load', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CodeEditor filePath="src/app.ts" content="" onChange={vi.fn()} />
      </NextIntlClientProvider>,
    );
    const recovering = screen.getByText(en.chunkError.recovering);
    expect(recovering.tagName).toBe('SPAN');
    expect(screen.queryByText(en.chunkError.title)).toBeNull();
    error.mockRestore();
  });
});
