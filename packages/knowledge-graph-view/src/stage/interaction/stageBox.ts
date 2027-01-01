/** The box of the whole stage: the canvas and every overlay over it. What listens to the ground listens here. */
export function stageBoxOf(canvas: HTMLElement): HTMLElement | null {
    return canvas.closest<HTMLElement>('[data-stage]') ?? canvas.parentElement;
}
