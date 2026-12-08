import type { DeltaRule } from '../../contract.js';
import { isJsPath, isTestPath, type TextView } from '../support/files.js';
import { stateSides, type Hit } from '../support/stateRule.js';

const COMMENT = /^([ \t]*)\/\/[ \t]*(.*)$/;
const CODE = /(?:[;{}]\s*$|^(?:const|let|var|return|if|import|await|throw|export|function)\b)/;
const DIRECTIVE = /^(?:eslint-|error-logging:)/;
const MIN_LINES = 2;

function hits(view: TextView): Hit[] {
    const out: Hit[] = [];
    const starts = view.lineStarts();
    let start = 0;
    let count = 0;
    for (const offset of starts) {
        const match = COMMENT.exec(view.lineText(offset));
        const text = match?.[2];
        if (match && text && view.isLineCommentAt(offset + match[1]!.length)
            && !DIRECTIVE.test(text) && CODE.test(text)) {
            if (count === 0) start = offset;
            count++;
        } else {
            if (count >= MIN_LINES) out.push({ offset: start, length: offset - start, key: 'commented-out-code' });
            count = 0;
        }
    }
    if (count >= MIN_LINES) out.push({ offset: start, length: view.text.length - start, key: 'commented-out-code' });
    return out;
}

export const commentedOutCode: DeltaRule = {
    id: 'commented-out-code',
    version: 1,
    dimension: 'ilities.maintainability',
    reads: ['content'],
    derive(input) {
        return stateSides(commentedOutCode, { files: (p) => isJsPath(p) && !isTestPath(p), hits, severity: 'warn' }, input);
    },
};
