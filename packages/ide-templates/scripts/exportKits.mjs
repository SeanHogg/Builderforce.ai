/**
 * `exportKits(outDir)` — writes every starter kit, composed, to `<outDir>/<name>/…` and a
 * `<outDir>/scenarios.json` index, the input of builderforce-webcontainers' scenario harness.
 * Nothing is published. Used by the `export-kits.mjs` CLI and by `validate-kits.mjs`.
 */
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { withKitModules } from './loadKits.mjs';

/** @returns {Promise<{ count: number, issues: string[] }>} */
export async function exportKits(outDir) {
  const out = path.resolve(outDir);
  return withKitModules(async (load) => {
    const { kitScenarios, scenarioIndex } = await load('src/kits/exportScenarios.ts');
    const { canReplaceExportDir, SCENARIOS_FILE } = await load('src/kits/exportDirRule.ts');
    const scenarios = kitScenarios();

    let existing = null;
    try {
      existing = await readdir(out);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw new Error(`Cannot read ${out}: ${error.message}`, { cause: error });
    }
    if (existing) {
      if (!canReplaceExportDir(existing)) {
        throw new Error(`Refusing to clear ${out}: it is not empty and has no ${SCENARIOS_FILE}, so it was not made by this script.`);
      }
      await rm(out, { recursive: true, force: true });
    }

    for (const scenario of scenarios) {
      for (const [file, content] of Object.entries(scenario.files)) {
        const target = path.join(out, scenario.name, ...file.split('/'));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, content);
      }
    }
    await mkdir(out, { recursive: true });
    await writeFile(path.join(out, SCENARIOS_FILE), `${JSON.stringify(scenarioIndex(scenarios), null, 2)}\n`);
    return { count: scenarios.length, issues: scenarios.flatMap((s) => s.issues.map((issue) => `${s.name}: ${issue}`)) };
  });
}
