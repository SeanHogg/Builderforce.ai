/**
 * Shaders are compiled beside the page, but a frame that needs one which is not ready makes the page wait for it. This says when they
 * are ready. three's own `compileAsync` is not used: it cannot be stopped, and it throws in a timer once a material has been freed.
 */

/** The longest it waits: what is asked about then counts as ready, and is drawn as it is. */
export const WARMUP_MOST_MS = 2000;
const LOOK_AGAIN_MS = 10;

export interface Shaders<M> {
    /** Starts the compile; the answer is every material in it. */
    compile(): Iterable<M>;
    /** Whether a material can be drawn with. One that was freed, or whose program is gone with its context, is not waited for. */
    isReady(material: M): boolean;
}

export class ShaderWarmup {
    /** What was last asked about, and whether its shaders are still awaited. */
    private asked: { of: unknown; waiting: boolean } | null = null;
    private look: ReturnType<typeof setTimeout> | undefined;
    private limit: ReturnType<typeof setTimeout> | undefined;

    /** Whether what `of` names can be drawn. A new one starts its compile; after a no, `again` is called once. A failure is told, and holds nothing. */
    ready<M>(of: unknown, shaders: Shaders<M>, again: () => void, failed: (error: Error) => void): boolean {
        if (this.asked && this.asked.of === of) return !this.asked.waiting;
        this.dispose();
        const mine = this.asked = { of, waiting: true };
        let left: M[] = [];
        const step = (work: () => void) => {
            try { work(); } catch (error) {
                left = [];
                failed(error instanceof Error ? error : new Error(String(error)));
            }
            if (!left.length) this.done(mine);
        };
        const awaitRest = () => { left = left.filter((material) => !shaders.isReady(material)); };
        step(() => { left = [...shaders.compile()]; awaitRest(); });
        if (!mine.waiting) return true;
        const look = () => {
            step(awaitRest);
            if (mine.waiting) this.look = setTimeout(look, LOOK_AGAIN_MS); else again();
        };
        this.look = setTimeout(look, LOOK_AGAIN_MS);
        this.limit = setTimeout(() => { this.done(mine); again(); }, WARMUP_MOST_MS);
        return false;
    }

    /** Waits for nothing more, and forgets what was asked. */
    dispose(): void {
        this.stop();
        this.asked = null;
    }

    private done(asked: { waiting: boolean }): void {
        asked.waiting = false;
        this.stop();
    }

    private stop(): void {
        clearTimeout(this.look);
        clearTimeout(this.limit);
    }
}
