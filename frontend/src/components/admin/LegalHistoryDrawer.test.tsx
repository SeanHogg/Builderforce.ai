import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const VERSIONS = [
  { id: 12, version: 2, changeKind: 'amend', content: 'newest-body', createdAt: '2026-12-02T00:00:00.000Z' },
  { id: 11, version: 1, changeKind: 'publish', content: 'oldest-body', createdAt: '2026-12-01T00:00:00.000Z' },
];

vi.mock('@/lib/adminApi', () => ({
  adminApi: { legalHistory: vi.fn(async () => VERSIONS) },
}));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorText: () => (e: unknown) => String(e) }));
vi.mock('@/components/SlideOutPanel', () => ({
  SlideOutPanel: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
    open ? <section aria-label={title}>{children}</section> : null,
}));
vi.mock('@/components/admin/LegalDocPreview', () => ({
  LegalDocPreview: ({ content }: { content: string }) => <div data-testid="preview">{content}</div>,
}));
vi.mock('@/components/admin/adminShared', async () => {
  const actual = await vi.importActual<typeof import('@/components/admin/adminShared')>('@/components/admin/adminShared');
  return { ...actual, useAdminFormat: () => ({ fmtDateTime: (value: string) => value }) };
});

const { LegalHistoryDrawer } = await import('./LegalHistoryDrawer');

describe('LegalHistoryDrawer', () => {
  it('regression: renders every version row and expands the newest one', async () => {
    render(<LegalHistoryDrawer context={{ docType: 'terms' }} onClose={() => {}} />);

    await waitFor(() => expect(screen.getByText('v2')).toBeInTheDocument());
    expect(screen.getByText('v1')).toBeInTheDocument();

    const rows = screen.getAllByRole('button');
    // The newest row opens in the effect that runs after the rows first render.
    await waitFor(() => expect(rows[0]).toHaveAttribute('aria-expanded', 'true'));
    expect(rows[1]).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('preview')).toHaveTextContent('newest-body');
    expect(screen.queryByText('oldest-body')).toBeNull();
  });
});
