import config from '../clients/vscode/vitest.config';
import {resolve} from 'node:path';
const alias = [
  {find:/^@seanhogg\/builderforce-brain-embedded$/, replacement:resolve('../../packages/brain-embedded/dist/index.mjs')},
  {find:/^@seanhogg\/builderforce-local-inference$/, replacement:resolve('../../packages/local-inference/src/index.ts')},
  ...config.resolve.alias,
];
export default {...config,resolve:{...config.resolve,alias},test:{...config.test,globalSetup:[]}};

