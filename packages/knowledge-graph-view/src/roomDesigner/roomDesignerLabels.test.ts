import { describe, expect, it } from 'vitest';
import { ROOM_DESIGNER_LABELS_EN, roomDesignerLabelsFrom } from './roomDesignerLabels';

describe('roomDesignerLabelsFrom', () => {
    it('reads every word through the host\'s flat lookup, keyed under its prefix', () => {
        const bundle: Record<string, string> = { 'worldRoom.download': 'Entwurf herunterladen', 'worldRoom.kind.sofa': 'Sofa (de)', 'worldRoom.layout.boardroom': 'Sitzungssaal' };
        const labels = roomDesignerLabelsFrom((key, fallback) => bundle[key] ?? fallback, 'worldRoom');
        expect(labels.download).toBe('Entwurf herunterladen');
        expect(labels.kind.sofa).toBe('Sofa (de)');
        expect(labels.layout.boardroom).toBe('Sitzungssaal');
        expect(labels.sell).toBe(ROOM_DESIGNER_LABELS_EN.sell);
        expect(labels.kind.chair).toBe(ROOM_DESIGNER_LABELS_EN.kind.chair);
    });

    it('keeps the English plural rules when the bundle has no summary forms', () => {
        const labels = roomDesignerLabelsFrom((_key, fallback) => fallback, 'worldRoom');
        expect(labels.summary({ seats: 1, pieces: 2, area: 30 })).toBe('1 seat · 2 pieces · 30 m²');
        expect(labels.summary({ seats: 0, pieces: 1, area: 9 })).toBe('No seats · 1 piece · 9 m²');
    });

    it('regression: a bundle\'s summary picks none / one / many like the web, not a "Seats: 0" label', () => {
        const bundle: Record<string, string> = {
            'worldRoom.summary.noSeats': 'Aucune place', 'worldRoom.summary.seat': '{n} place', 'worldRoom.summary.seats': '{n} places',
            'worldRoom.summary.piece': '{n} meuble', 'worldRoom.summary.pieces': '{n} meubles', 'worldRoom.summary.area': '{area} m²',
        };
        const labels = roomDesignerLabelsFrom((key, fallback) => bundle[key] ?? fallback, 'worldRoom');
        expect(labels.summary({ seats: 4, pieces: 6, area: 42 })).toBe('4 places · 6 meubles · 42 m²');
        expect(labels.summary({ seats: 1, pieces: 1, area: 9 })).toBe('1 place · 1 meuble · 9 m²');
        expect(labels.summary({ seats: 0, pieces: 2, area: 9 })).toBe('Aucune place · 2 meubles · 9 m²');
    });
});
