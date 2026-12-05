/** Per-root values noted by one part of a review and read by another, in process. */
export function createRootNotes<T>() {
    const notes = new Map<string, T>();
    return {
        note(rootId: string, value: T | undefined): void {
            if (value === undefined) notes.delete(rootId);
            else notes.set(rootId, value);
        },
        peek: (rootId: string): T | undefined => notes.get(rootId),
        take(rootId: string): T | undefined {
            const value = notes.get(rootId);
            notes.delete(rootId);
            return value;
        },
    };
}
