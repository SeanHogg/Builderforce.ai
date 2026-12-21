import { readFileSync } from "node:fs";
import { compareAdapters, gradedRunner, heldOut, referenceRunner } from "../src/adapterTrial.ts";

try {
  const [training, evaluation, current, candidate, mode, source, ...extra] = process.argv.slice(2);
  if (extra.length || !source || !["graded", "reference"].includes(mode)) {
    throw new Error("Usage: adapter-trial TRAIN HELDOUT CURRENT CANDIDATE graded RUNS | reference CHAT_URL");
  }
  const read = path => readFileSync(path, "utf8");
  const tasks = heldOut(read(training), read(evaluation));
  const run = mode === "graded" ? gradedRunner(read(source)) : referenceRunner(source);
  const report = await compareAdapters(tasks, current, candidate, run);
  console.log(JSON.stringify({ mode, ...report }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
