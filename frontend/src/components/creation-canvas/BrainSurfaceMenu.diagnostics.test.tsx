import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BrainSurfaceMenu } from './BrainSurfaceMenu';
import { CanvasDiagnosticsProvider, type CanvasDiagnostics } from './canvasDiagnosticsContext';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const menu = () => <BrainSurfaceMenu mode="docked" showExecutionSteps={false} onShowExecutionStepsChange={() => undefined} />;
const open = () => fireEvent.click(screen.getByRole('button', { name: 'More Brain options' }));

describe('the Brain chat menu\'s Copy diagnostics', () => {
  it('regression: offers Copy diagnostics wherever a canvas publishes its report, and choosing it copies that ONE report', () => {
    const report: CanvasDiagnostics = { buildDiagnostics: vi.fn(() => 'report'), copyDiagnostics: vi.fn(async () => undefined) };
    render(<CanvasDiagnosticsProvider value={report}>{menu()}</CanvasDiagnosticsProvider>);
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy diagnostics' }));
    expect(report.copyDiagnostics).toHaveBeenCalledOnce();
    // Choosing a row closes the menu, as every other row does.
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('is not offered outside a canvas, where there is no report to copy', () => {
    render(menu());
    open();
    expect(screen.queryByRole('menuitem', { name: 'Copy diagnostics' })).toBeNull();
  });
});
