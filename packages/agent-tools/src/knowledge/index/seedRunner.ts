/**
 * The host index's seed, single-flight (G128). Every load asks for the seed (`hostIndex.ts`); a load runs again after the
 * engine is dropped (a commit whose rollback failed) or after an unreadable file reads again — possibly while the seed the
 * previous load asked for is still staging. Starting a second one then would run two seeds of the same root side by side
 * (their commits interleaving on the exclusive chain, each staging the whole tree). Instead a request while one runs is
 * remembered, and the seed runs ONCE more after it settles: the reloaded engine is then seeded whether the running seed
 * committed before or after the drop, and never two at once.
 *
 * The seed itself runs in the background: nothing awaits it, so a seed that calls back into the index (its commit, a read)
 * cannot wait on the load or the section that asked for it.
 */

export class SeedRunner {
    private active = false;
    private again = false;

    constructor(private readonly seed: () => Promise<void>, private readonly onError: (e: unknown) => void) {}

    /** Starts the seed now, or — one is running — once more after it. Requests while it runs coalesce into that one rerun. */
    request(): void {
        if (this.active) {
            this.again = true;
            return;
        }
        this.active = true;
        void this.drain();
    }

    private async drain(): Promise<void> {
        try {
            do {
                this.again = false;
                try {
                    await this.seed();
                } catch (e) {
                    this.onError(e);
                }
            } while (this.again);
        } finally {
            this.active = false;
        }
    }
}
