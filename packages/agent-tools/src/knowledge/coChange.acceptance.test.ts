import { expect, it } from 'vitest';
import { coChangeRecallAtK, srcRef } from '@seanhogg/builderforce-memory/knowledge';
import { gitHistoryPort } from '../node-git-history.js';
import { HISTORY_DAYS, HISTORY_MAX_COMMITS } from './historyPort.js';

const root = process.env.BF_KNOWLEDGE_REVIEW_REPO;

it.runIf(!!root)('meets the held-out co-change recall@8 threshold on repository history', async () => {
    const history = await gitHistoryPort(root!, { onWarn: console.warn });
    expect(history, 'The acceptance root needs its own Git history').toBeDefined();
    const commits = await history!.commits(HISTORY_DAYS, HISTORY_MAX_COMMITS);
    const recall = coChangeRecallAtK(commits.map(({ at, fileCount, paths }) => ({
        at, fileCount, refs: paths.map((path) => srcRef('acceptance', path)),
    })), 8);
    console.info({ commits: commits.length, ...recall });
    expect(recall).toHaveProperty('recall');
    if ('recall' in recall) expect(recall.recall).toBeGreaterThanOrEqual(0.5);
}, 180_000);
