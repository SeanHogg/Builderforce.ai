/** The outline of what is carried over the ground in Build, outside React: a pointer move repaints it and commits no render. */

import type { Standing } from './buildGrabs';

export class BuildGhost {
    standing: Standing | null = null;
    private readonly listeners = new Set<() => void>();

    show(standing: Standing | null): void {
        if (standing === this.standing) return;
        this.standing = standing;
        for (const listener of this.listeners) listener();
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }
}
