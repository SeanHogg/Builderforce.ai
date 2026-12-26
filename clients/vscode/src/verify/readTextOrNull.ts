import * as fs from "fs/promises";
import { messageOf } from "../shared/messageOf";

/** The codes of a path that is simply not there. */
const ABSENT = new Set(["ENOENT", "ENOTDIR"]);

/**
 * The verifier's file reader: a file's UTF-8 text, or null when it cannot be read. An absent file is the ordinary answer to a
 * probe (a lockfile, a guard script) and is silent; any other failure is told to `log`, because the check goes on without the file.
 */
export const readTextOrNull = (log?: (line: string) => void) => async (abs: string): Promise<string | null> => {
  try {
    return await fs.readFile(abs, "utf8");
  } catch (error) {
    if (!ABSENT.has((error as NodeJS.ErrnoException).code ?? "")) log?.(`[verify] could not read ${abs}: ${messageOf(error)}`);
    return null;
  }
};
