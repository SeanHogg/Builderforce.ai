// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { CAMERAS } from './cameras';
import { CameraMenu, cameraMenuItems } from './CameraMenu';

describe('CameraMenu', () => {
    it('lists the registry\'s switcher cameras by their switcher names, City first (mockup VIEWS: "City", not "World")', () => {
        const items = cameraMenuItems(L, CAMERAS);
        expect(items.map((i) => i.id)).toEqual(CAMERAS.filter((c) => c.switcher !== false).map((c) => c.id));
        expect(items[0]).toEqual({ id: 'transit', label: 'City' });
    });

    it('marks the current camera, picks on click, and keeps a disabled camera listed with its reason', () => {
        const onPick = vi.fn();
        render(<CameraMenu items={cameraMenuItems(L, CAMERAS)} current="graph" onPick={onPick} enabled={(id) => id !== 'list'} note="why" />);
        expect(screen.getByTestId('kg-camera-graph').getAttribute('aria-current')).toBe('true');
        fireEvent.click(screen.getByTestId('kg-camera-system'));
        expect(onPick).toHaveBeenCalledWith('system');
        const list = screen.getByTestId('kg-camera-list') as HTMLButtonElement;
        expect(list.disabled).toBe(true);
        expect(list.title).toBe('why');
    });
});
