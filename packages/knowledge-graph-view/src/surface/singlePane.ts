/**
 * The layout shows ONE pane at a time (≤900px, `layout.columnsOf`): the stage's code pane then covers the picture whatever the stage box's width, so the
 * code dock never splits beside it. Provided by `surface/ViewColumns.tsx`, read by `stage/overlay/useCodeDock.ts`.
 */

import { createContext, useContext } from 'react';

export const SinglePaneContext = createContext(false);

export const useSinglePane = (): boolean => useContext(SinglePaneContext);
