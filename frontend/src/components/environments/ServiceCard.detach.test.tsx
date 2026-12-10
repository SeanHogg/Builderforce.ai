import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { actionLabelKey } from '@/lib/environments/serviceDisplay';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { ServiceCard } = await import('./ServiceCard');

const api = fixtureView(RUNNING_STATES).services.find((service) => service.id === 'api')!;
const stoppedApi = fixtureView([{ id: 'api', state: 'stopped', restarts: 0 }] as never).services.find((service) => service.id === 'api')!;

describe('actionLabelKey', () => {
  it('relabels stop and start for a detach session only', () => {
    expect(actionLabelKey('stop', 'detach')).toBe('detach');
    expect(actionLabelKey('start', 'detach')).toBe('reattach');
    expect(actionLabelKey('restart', 'detach')).toBe('restart');
    expect(actionLabelKey('stop', 'stop')).toBe('stop');
    expect(actionLabelKey('start', undefined)).toBe('start');
  });
});

describe('ServiceCard — detach sessions and logs', () => {
  it('regression: a detach session offers Detach with the container-keeps-running hint, never Stop', () => {
    render(<ServiceCard service={api} busy={false} onCommand={vi.fn()} stopKind="detach" />);
    expect(screen.getByRole('button', { name: 'Detach' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(screen.getByText(/The container keeps running/)).toBeInTheDocument();
  });

  it('regression: a detached service reads Detached and offers Reattach, never Start', () => {
    const onCommand = vi.fn();
    render(<ServiceCard service={stoppedApi} busy={false} onCommand={onCommand} stopKind="detach" />);
    expect(screen.getByText('Detached')).toBeInTheDocument();
    expect(screen.queryByText('Stopped')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reattach' }));
    expect(onCommand).toHaveBeenCalledWith('start', 'api');
  });

  it('keeps Stop / Start and the plain state word for a session whose stop really stops', () => {
    render(<ServiceCard service={api} busy={false} onCommand={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(screen.queryByText(/The container keeps running/)).toBeNull();
  });

  it('regression: Logs is not rendered when the session has no logs to open', () => {
    const { rerender } = render(<ServiceCard service={api} busy={false} onCommand={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Logs' })).toBeNull();
    const onOpenLogs = vi.fn();
    rerender(<ServiceCard service={api} busy={false} onCommand={vi.fn()} onOpenLogs={onOpenLogs} />);
    fireEvent.click(screen.getByRole('button', { name: 'Logs' }));
    expect(onOpenLogs).toHaveBeenCalledWith('api');
  });
});
