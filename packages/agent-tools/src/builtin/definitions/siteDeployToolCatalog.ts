import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const siteDeployToolCatalog = named({
  'site.deploy_targets': {
    description: 'List where this project can be deployed (static subdomain, Workers, GitHub Actions) and which are available.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'site.status': {
    description: 'The published site for this project: its subdomain, live URL and current version.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'site.publish': {
    description:
      'Publish a BUILT app to its xxx.builderforce.ai subdomain. Build locally first (for example npm run build), then send the contents of the dist/ folder as assets '
      + '(path relative to dist, base64 content). Optionally pass a subdomain to claim. Returns the live url and versionToken.',
    parameters: obj({
      projectId: N,
      subdomain: S,
      assets: {
        type: 'array',
        items: obj({ path: S, contentBase64: S }, ['path', 'contentBase64']),
      },
    }, ['projectId', 'assets']),
    mutates: true,
  },
  'site.releases': {
    description: 'List the published versions of this project\'s site. Use a versionToken from here with site.restore_release to roll back.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'site.restore_release': {
    description: 'Roll the live site back to an earlier release. Get the versionToken from site.releases.',
    parameters: obj({ projectId: N, versionToken: S }, ['projectId', 'versionToken']),
    mutates: true,
  },
  'site.deploy_runs': {
    description: 'Recent deploy runs for this project (CI publishes and Worker deploys), with their steps and outcome.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'site.redeploy_worker': {
    description: 'Redeploy a previously recorded Worker commit (rollback for the Workers target). Take the sha from site.deploy_runs.',
    parameters: obj({ projectId: N, sha: S }, ['projectId', 'sha']),
    mutates: true,
  },
});
