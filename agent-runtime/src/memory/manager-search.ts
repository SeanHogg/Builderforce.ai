import {
  searchKeyword as searchSqliteKeyword,
  searchVector as searchSqliteVector,
} from "@builderforce/agent-tools/node-code-index/sqlite-memory";
import { truncateUtf16Safe } from "../utils.js";

export {
  listChunks,
  type SearchRowResult,
  type SearchSource,
} from "@builderforce/agent-tools/node-code-index/sqlite-memory";

export function searchVector(
  params: Omit<Parameters<typeof searchSqliteVector>[0], "truncateSnippet">,
) {
  return searchSqliteVector({ ...params, truncateSnippet: truncateUtf16Safe });
}

export function searchKeyword(
  params: Omit<Parameters<typeof searchSqliteKeyword>[0], "truncateSnippet">,
) {
  return searchSqliteKeyword({ ...params, truncateSnippet: truncateUtf16Safe });
}
