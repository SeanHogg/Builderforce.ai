/**
 * W2: Capacitor Configuration Detector
 * 
 * Detects Capacitor/Ionic configuration for mobile apps.
 */

import type { BlueprintDetector } from '@builderforce/creation-canvas-contract';
import { SERVICE_KINDS } from '@builderforce/creation-canvas-contract';
import { detectFromPackageJson } from './packageJsonDetector';

/** Assumed when `package.json` names no web framework with a known port. */
const FALLBACK_WEB_PORT = 3000;

/** The web layer's dev commands: the `dev` script by default, `start` when it is the only one. */
const DEV_SCRIPT_COMMAND = 'npm run dev';
const START_SCRIPT_COMMAND = 'npm start';

/**
 * The app's web layer as `package.json` declares it: its dev command (`npm run dev`, else
 * `npm start` when only a start script exists, as in an Ionic Angular app) and its port.
 */
function webLayer(packageJson: string | undefined): { devCommand: string; ports: number[] } {
  const fallback = { devCommand: DEV_SCRIPT_COMMAND, ports: [FALLBACK_WEB_PORT] };
  if (!packageJson) return fallback;
  try {
    const scripts: Record<string, string> = JSON.parse(packageJson)?.scripts ?? {};
    const devCommand = !scripts.dev && scripts.start ? START_SCRIPT_COMMAND : DEV_SCRIPT_COMMAND;
    const ports = detectFromPackageJson(packageJson).services?.[0]?.ports ?? [];
    return { devCommand, ports: ports.length > 0 ? ports : fallback.ports };
  } catch {
    // error-logging: an unparsable package.json is reported by its own detector; the app is still detected.
    return fallback;
  }
}

export const capacitorConfigDetector: BlueprintDetector = {
  id: 'capacitor-config',
  name: 'Capacitor Configuration',
  reads: ['capacitor.config.ts', 'capacitor.config.js', 'capacitor.config.json', 'package.json'],
  detect: (files: Map<string, string>): any => {
    const result: any = {
      sources: { capacitorConfig: false },
      services: [],
    };

    const capacitorConfigTs = files.get('capacitor.config.ts');
    const capacitorConfigJs = files.get('capacitor.config.js');
    const capacitorConfigJson = files.get('capacitor.config.json');

    if (capacitorConfigTs || capacitorConfigJs || capacitorConfigJson) {
      result.sources.capacitorConfig = true;

      const configContent = capacitorConfigTs || capacitorConfigJs || capacitorConfigJson || '';

      // Try to parse JSON config for more details
      let config: any = {};
      try {
        if (capacitorConfigJson) {
          config = JSON.parse(capacitorConfigJson);
        }
      } catch {
        // An unparsable capacitor.config.json is still the platform's config file: the app is
        // detected, with defaults in place of the details it would have given.
        config = {};
      }

      const web = webLayer(files.get('package.json'));
      // Build the service
      result.services.push({
        id: 'capacitor',
        kind: SERVICE_KINDS.MOBILE_CAPACITOR,
        rootDir: '.',
        packageManager: 'npm',
        installCommand: 'npm install',
        // The web layer's dev server; `cap run` needs a device toolchain.
        devCommand: web.devCommand,
        buildCommand: 'npx cap sync',
        startCommand: 'npx cap open',
        verifyCommand: null,
        outputDir: 'android/app/build/outputs',
        ports: web.ports,
        envVars: [],
        isPrimary: true,
      });
    }

    return result;
  },
};
