// @vitest-environment jsdom
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

const surfaceCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'agentWorldSurface.css'), 'utf8');
const openMenu = (testId: string) => {
    const details = screen.getByTestId(testId) as HTMLDetailsElement;
    act(() => { details.open = true; details.dispatchEvent(new Event('toggle')); });
    return within(details);
};

afterEach(() => {
    cleanup();
    sessionStorage.clear();
});

describe('Site picker', () => {
    it('regression: Site offers workspace and project selection even before projects load', () => {
        const open = vi.fn(), onLibrary = vi.fn();
        render(<AgentWorldSurface workspacePicker={{ label: 'Workspace picker', projectLabel: 'Project picker', open }}
            siteName="Selected project" onLibrary={onLibrary} />);
        expect(screen.getByTestId('agent-world-project').querySelector('summary')?.textContent).toContain('Selected project');
        fireEvent.click(openMenu('agent-world-project').getByText('Workspace picker'));
        expect(open).toHaveBeenCalledOnce();
        fireEvent.click(openMenu('agent-world-project').getByText('Project picker'));
        expect(onLibrary).toHaveBeenCalledWith('open');
    });

    it('regression: the Site menu and header paint above the open project drawer', () => {
        expect(surfaceCss).toContain('.aw-header { position: relative; z-index: calc(var(--bf-z-overlay, 20) + 2); }');
    });
});

it('regression: the active review card stays below the toolbar', () => {
    expect(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'siteSign.css'), 'utf8')).toContain(".aw-stage > .aw-sign[data-status='loading']:not([data-guidance]) { inset: auto auto 12px 40px;");
});
