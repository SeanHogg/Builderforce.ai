import type { DeltaRule } from '../../contract.js';
import { isJsPath, isTestPath, type TextView } from '../support/files.js';
import { topLevelArgs } from '../support/statements.js';
import { stateSides, type Hit } from '../support/stateRule.js';

const CONTROL = /^(?:if|for|while|switch|catch|with|await|return|throw|yield|typeof|void|delete|new|in|of)$/;
const NAME = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*$/;
const FUNCTION = /\bfunction\s*\*?\s*(?:[A-Za-z_$][\w$]*\s*)?$/;
const TYPE_PARAMETERS = /<[^;{}\n]+>\s*$/;
const RETURN_TYPE = /^\s*:\s*/;
const HEADER_LOOKAROUND = 200;

function hits(view: TextView, maxParams: number): Hit[] {
    const out: Hit[] = [];
    const opens: number[] = [];
    // Each parameter after the first needs a comma. Count even nested commas
    // for a cheap upper bound before inspecting headers and type arguments.
    let commas = 0;
    const bare = view.bare;
    for (let at = 0; at < bare.length; at++) {
        if (bare[at] === ',') commas++;
        if (bare[at] === '(') opens.push(at, commas);
        if (bare[at] !== ')') continue;
        const startCount = opens.pop();
        const open = opens.pop();
        if (open === undefined || startCount === undefined || commas - startCount + 1 <= maxParams) continue;
        const prefix = bare.slice(Math.max(0, open - HEADER_LOOKAROUND), open).replace(TYPE_PARAMETERS, '');
        const suffix = bare.slice(at + 1, at + 1 + HEADER_LOOKAROUND).trimStart();
        const ending = RETURN_TYPE.test(suffix) ? /^(?:[^;{}\n]*?)(=>|\{)/.exec(suffix)?.[1] : suffix.slice(0, 2);
        const name = NAME.exec(prefix)?.[1];
        const method = name && !CONTROL.test(name) && ending?.startsWith('{');
        if (!FUNCTION.test(prefix) && ending !== '=>' && !method) continue;
        const count = topLevelArgs(bare, open, at, { typeArguments: true }).length;
        if (count > maxParams) out.push({
            offset: open, length: at - open + 1, key: 'parameters', params: { count, maxParams },
        });
    }
    return out;
}

export const longParameterList: DeltaRule = {
    id: 'long-parameter-list',
    version: 1,
    dimension: 'ilities.maintainability',
    reads: ['content'],
    derive(input) {
        return stateSides(longParameterList, {
            files: (p) => isJsPath(p) && !isTestPath(p),
            hits: (view) => hits(view, input.registries.maxParams),
            severity: 'warn',
        }, input);
    },
};
