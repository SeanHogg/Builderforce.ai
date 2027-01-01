import type { IconBarItem } from '@builderforce/design-system/react';

/** One choice of a view's icon row: the `data-seg` hook the checks and the render probe find it by, and its label as its name. */
export function segItem(id: string, label: string, icon: string | undefined, more: Partial<IconBarItem> & { testId?: string | undefined } = {}): IconBarItem {
    const { testId, ...rest } = more;
    return { id, label, name: label, icon, data: { 'data-seg': id, 'data-testid': testId }, ...rest };
}
