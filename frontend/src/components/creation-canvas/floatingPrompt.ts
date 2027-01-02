/** The prompt while it floats over the board (`CanvasComposer`), for what has to stand clear of it. Docked, it is a row of the Brain panel. */
export const FLOATING_PROMPT = '[data-testid="canvas-composer"][data-placement="float"]';
/** All that is pressed at the foot of the World: the prompt, and the bar over its ground (`WorldBarRow`). A card never lies over either. */
export const GROUND_CONTROLS = `${FLOATING_PROMPT}, [data-testid="world-object-bar"]`;
