/**
 * THE answer to "is any of these models here?" when some of them cannot be read. The store's
 * `anyReady` and the editor's provisioning both ask it, so one unreadable folder means the same to both.
 */
import type { HfModelStore } from '@seanhogg/builderforce-local-inference/model-store';
import { messageOf, reportStoreProblem } from './partFile.js';

/**
 * A model whose files cannot be read is reported and never hides a ready one. With none ready the
 * answer is unknown, not "no": the first read failure is thrown.
 */
export async function anyModelReady(
    status: HfModelStore['status'],
    refs: readonly string[],
    report: (line: string) => void = reportStoreProblem,
): Promise<boolean> {
    const failures: unknown[] = [];
    const states = await Promise.all(
        refs.map((ref) =>
            status(ref).catch((e: unknown) => {
                report(`[bfi] model ${ref} unreadable: ${messageOf(e)}`);
                failures.push(e);
                return undefined;
            }),
        ),
    );
    if (states.includes('ready')) return true;
    if (failures.length > 0) throw failures[0];
    return false;
}
