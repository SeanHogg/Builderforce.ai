/**
 * What the stage does with a frame that threw. A host that handles render failures (`onRenderError`: the stage host swaps
 * in its List fallback) gets the error and the stage stops drawing. A stage with no such host (the World's empty lot) used
 * to stop drawing just the same, silently: its canvas kept the last frame (or nothing) for good while its DOM signs still
 * drew. Now every failure is reported to the render trace, and a stage with no host draws again on the next frame asked for;
 * the same failure repeating is reported once, not once per frame.
 */

export interface FrameFailures {
    /** The stage has stopped drawing (a host took the failure). */
    failed: boolean;
    /** The last failure reported, so a repeating one is not reported every frame. */
    reported: string | null;
}

export const frameFailures = (): FrameFailures => ({ failed: false, reported: null });

export function onFrameFailure(state: FrameFailures, thrown: unknown, report: (error: Error) => void, host?: (error: Error) => void): void {
    const error = thrown instanceof Error ? thrown : new Error(String(thrown));
    if (host) {
        state.failed = true;
        host(error);
        return;
    }
    if (state.reported === error.message) return;
    state.reported = error.message;
    report(error);
}

/** A frame drew: a later failure is news again. */
export function onFrameDrawn(state: FrameFailures): void {
    state.reported = null;
}
