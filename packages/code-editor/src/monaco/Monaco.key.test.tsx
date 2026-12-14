import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MonacoEdit, type MonacoLoader, type MonacoReactModule } from './Monaco';

describe('MonacoEdit key', () => {
    it('regression: MonacoEdit remounts per file path so one file\'s model never overwrites another', async () => {
        let mounts = 0;
        // A Monaco editor stand-in that counts how many times it is MOUNTED (not rendered): a remount is a new instance.
        const Editor = (props: { path: string }) => {
            useEffect(() => { mounts += 1; }, []);
            return <div data-fake-editor={props.path} />;
        };
        const module: MonacoReactModule = { default: Editor, DiffEditor: () => null };
        const load: MonacoLoader = () => Promise.resolve(module);
        const props = { text: 'x', onChange: () => undefined, load, loading: null } as const;

        const view = render(<MonacoEdit path="proj/a.ts" {...props} />);
        await waitFor(() => expect(view.container.querySelector('[data-fake-editor="proj/a.ts"]')).not.toBeNull());
        await waitFor(() => expect(mounts).toBe(1));

        view.rerender(<MonacoEdit path="proj/b.ts" {...props} />);
        await waitFor(() => expect(view.container.querySelector('[data-fake-editor="proj/b.ts"]')).not.toBeNull());
        await waitFor(() => expect(mounts).toBe(2));

        // The same path again is NOT a remount.
        view.rerender(<MonacoEdit path="proj/b.ts" {...props} text="changed" />);
        expect(mounts).toBe(2);
    });
});
