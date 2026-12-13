import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CanvasSitesProvider, useCanvasSites } from './canvasSites';

function Reader() {
  const { publishSite } = useCanvasSites();
  return <button type="button" onClick={() => publishSite()}>publish</button>;
}

describe('canvasSites — the one publish dispatcher, read from context', () => {
  it('regression: a region reads publishSite from the provider rather than a prop', () => {
    const publishSite = vi.fn();
    render(<CanvasSitesProvider publishSite={publishSite} inspectorValue={{} as never}><Reader /></CanvasSitesProvider>);
    screen.getByRole('button', { name: 'publish' }).click();
    expect(publishSite).toHaveBeenCalledTimes(1);
  });

  it('regression: the inspector board is read from the same provider as the publish dispatcher', () => {
    const inspectorValue = { sessionId: 's-sites' } as never;
    function InspectorReader() { return <span>{(useCanvasSites().inspectorValue as { sessionId: string }).sessionId}</span>; }
    render(<CanvasSitesProvider publishSite={vi.fn()} inspectorValue={inspectorValue}><InspectorReader /></CanvasSitesProvider>);
    expect(screen.getByText('s-sites')).toBeTruthy();
  });

  it('fails loudly outside a provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Reader />)).toThrow(/CanvasSitesProvider/);
    spy.mockRestore();
  });
});
