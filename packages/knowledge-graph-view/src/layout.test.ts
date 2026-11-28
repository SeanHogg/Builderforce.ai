import { describe, expect, it } from 'vitest';
import { COMPACT_WIDTH } from './graphModel';
import {
    CODE_SPLIT_WIDTH, DOCK_RAIL, answerColumnPx, DRAWER_SHEET_WIDTH, LINES_RAIL_WIDTH, LINES_STACK_WIDTH, PHONE_WIDTH, WIDE_COLUMNS_WIDTH, columnsOf, layoutOf, onePaneStage,
} from './layout';

describe('the rail breakpoints', () => {
    it('are ordered, and the compact width still lives in graphModel', () => {
        expect(PHONE_WIDTH).toBeLessThan(COMPACT_WIDTH);
        expect(COMPACT_WIDTH).toBeLessThan(LINES_STACK_WIDTH);
        expect(LINES_STACK_WIDTH).toBeLessThan(DRAWER_SHEET_WIDTH);
    });

    it('reads an unmeasured container (0) as the full layout', () => {
        expect(layoutOf(0)).toEqual({ compact: false, phone: false, linesStacked: false, drawerSheet: false });
    });

    it('wide: the desktop grid, the drawer a column', () => {
        expect(layoutOf(1400)).toEqual({ compact: false, phone: false, linesStacked: false, drawerSheet: false });
    });

    it("at or under 900px (the prototype's max-width) the drawer is a bottom sheet and the header wraps", () => {
        expect(layoutOf(DRAWER_SHEET_WIDTH)).toMatchObject({ drawerSheet: true });
        expect(layoutOf(DRAWER_SHEET_WIDTH + 1)).toMatchObject({ drawerSheet: false });
    });

    it('below the Lines breakpoint the Lines list stacks too', () => {
        expect(layoutOf(LINES_STACK_WIDTH - 1)).toMatchObject({ linesStacked: true, drawerSheet: true, compact: false });
        expect(layoutOf(LINES_STACK_WIDTH)).toMatchObject({ linesStacked: false });
    });

    it('below the compact and phone widths those flags turn on', () => {
        expect(layoutOf(COMPACT_WIDTH - 1)).toMatchObject({ compact: true, phone: false });
        expect(layoutOf(PHONE_WIDTH - 1)).toMatchObject({ compact: true, phone: true });
    });
});

describe('the columns', () => {
    it('are three above 1200px (an unmeasured container reads as wide), the picture plus one side column to 901px, one pane at a time at or under 900px', () => {
        expect(columnsOf(0)).toBe('wide');
        expect(columnsOf(WIDE_COLUMNS_WIDTH + 1)).toBe('wide');
        expect(columnsOf(WIDE_COLUMNS_WIDTH)).toBe('side');
        expect(columnsOf(DRAWER_SHEET_WIDTH + 1)).toBe('side');
        expect(columnsOf(DRAWER_SHEET_WIDTH)).toBe('single');
        expect(columnsOf(360)).toBe('single');
    });

    it('leaves a stage box wide enough to split the code beside the picture on every wide container (the Answer column is at most 28% / 400px)', () => {
        for (let width = WIDE_COLUMNS_WIDTH + 1; width <= 1920; width++) expect(onePaneStage(width - answerColumnPx(width))).toBe(false);
    });

    it('does not shrink that box by the Lines rail: on a camera with a code pane the Lines list is a tab of the pane, so 1201..1450px with Lines open still splits', () => {
        for (const width of [1201, 1300, 1450]) expect(onePaneStage(width - answerColumnPx(width))).toBe(false);
        // The 250px rail beside the scene would have dropped the box under the split width: that rail is only drawn where there is no code pane.
        expect(onePaneStage(WIDE_COLUMNS_WIDTH + 1 - answerColumnPx(WIDE_COLUMNS_WIDTH + 1) - LINES_RAIL_WIDTH)).toBe(true);
    });

    it('shows ONE pane wherever the stage box is too narrow to split', () => {
        expect(onePaneStage(CODE_SPLIT_WIDTH - 1)).toBe(true);
        expect(onePaneStage(CODE_SPLIT_WIDTH)).toBe(false);
        expect(onePaneStage(0)).toBe(false); // unmeasured
    });

    it('keeps the Lines rail constants the dock uses', () => {
        expect(LINES_RAIL_WIDTH).toBeGreaterThan(DOCK_RAIL);
    });
});
