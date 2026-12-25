/** The performance checks as a Node host runs them: bound to the tree parser. Tests only. */
import { duplicateSyntaxPort } from "@builderforce/code/parse/node";
import * as performance from "./performance.js";
import * as sourcePerformance from "./sourcePerformance.js";

const parse = duplicateSyntaxPort();

export const analyzePerformance = (input: unknown) => performance.analyzePerformance(input,undefined,parse);
export const compareSource = (source: string, before?: string, path?: string, language?: string) =>
  sourcePerformance.compareSource(source,before,path,language,parse);
