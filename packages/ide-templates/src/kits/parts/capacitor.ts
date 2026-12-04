/**
 * The `capacitor` frontend part: the `react-vite` part (the ONE copy of those bytes) plus
 * Capacitor's packages and config, so the same web app ships as a phone app.
 */
import type { KitPart } from '../types';
import { frontendFragment } from './fragments';
import { REACT_VITE } from './reactVite';
import { withDependencies } from './viteFrontend';

const CAPACITOR_VERSION = '9.1.0';

const CONFIG_JSON = JSON.stringify({ appId: 'ai.builderforce.starter', appName: 'Starter', webDir: 'dist' }, null, 2);

export const CAPACITOR: KitPart = {
  ...REACT_VITE,
  id: 'capacitor',
  label: 'Capacitor (React + Vite) — mobile',
  aliases: [],
  formFactor: 'phone',
  deviceNotes: 'On a device, build with `VITE_API_URL` set to an API address the phone can reach (ending in `/api`), then `npm install @capacitor/android`, `npx cap add android`, `npm run cap:sync` and `npx cap run android`.',
  files: {
    ...REACT_VITE.files,
    'package.json': withDependencies(
      REACT_VITE.files['package.json']!,
      { '@capacitor/core': CAPACITOR_VERSION, '@capacitor/cli': CAPACITOR_VERSION },
      { 'cap:sync': 'vite build && cap sync' },
    ),
    'capacitor.config.json': CONFIG_JSON,
  },
  manifest: frontendFragment({ runtime: 'capacitor', command: 'npm run dev', install: 'npm install', installRuntime: 'node' }),
};
