/** `sink`, which may throw, as one that never does: what it was told and why it failed then go to the console. */
export function guardedSink<T>(sink: ((value: T) => void) | undefined): (value: T) => void {
    return (value) => {
        try {
            sink?.(value);
        } catch (failure) {
            console.error('[knowledge-index] a report could not be delivered', { report: value, failure });
        }
    };
}
