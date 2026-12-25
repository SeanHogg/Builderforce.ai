import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// Exercise the actual tsx bootstrap. Vitest resolves .js -> .ts independently.
it("starts the standalone CLI and resolves its SQL analyzer", () => {
  const dir = mkdtempSync(join(tmpdir(), "bench-performance-"));
  try {
    const input = join(dir, "sample.json");
    writeFileSync(input, JSON.stringify({path:"probe.sql",source:"SELECT id FROM users"}));
    const bin = fileURLToPath(new URL("../bin/bench.mjs", import.meta.url));
    const { BUILDERFORCE_TSX, TSX_TSCONFIG_PATH, ...env } = process.env;
    const result = spawnSync(process.execPath,[bin,"performance","--input",input],{
      env, cwd:dir, encoding:"utf8", timeout:60000,
    });
    expect(result.status, result.error?.message ?? result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({language:"sql",status:"pass"});
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
},65000);
