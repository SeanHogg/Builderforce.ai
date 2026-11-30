/**
 * W2: GitHub Workflows Detector
 *
 * Detects GitHub Actions workflow files.
 */
import type { BlueprintSourceFlags } from '@builderforce/creation-canvas-contract';
import { pathGlobRegExp } from '../pathGlob';
import type { AppDetector } from '../types';

const reads = ['.github/workflows/*.yml', '.github/workflows/*.yaml'];
const workflowPaths = reads.map(pathGlobRegExp);

export const githubWorkflowsDetector: AppDetector = {
  id: 'github-workflows',
  name: 'GitHub Workflows',
  reads,
  prefixSafe: ['*.yml', '*.yaml'],
  detect(files) {
    const githubWorkflows = [...files.keys()].some((path) => workflowPaths.some((pattern) => pattern.test(path)));
    // A detector reports its own source flag, which the registry merges with the others.
    return { sources: { githubWorkflows } as BlueprintSourceFlags };
  },
};
