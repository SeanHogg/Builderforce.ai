/**
 * knowledge/documents/withFsDocumentText.ts — `withDocumentText` over the filesystem port a `createFsDirectorySource`
 * reads through, so a host that lists a folder also reads its pdf/office files as the text of their content.
 *
 * Lives beside the extractor, not inside `fsDirectorySource.ts`: the directory source is in the knowledge barrel every
 * Worker imports, and the extractor (pdf.js) must stay out of it. Hosts that read documents import this from
 * `@builderforce/agent-tools/documents`.
 */

import type { DirectorySource } from '@seanhogg/builderforce-memory/knowledge';
import { normalizePath, type KnowledgeFs } from '../fsDirectorySource.js';
import { slashPath } from '../rootRelative.js';
import { withDocumentText, type DocumentAwareSource } from './withDocumentText.js';

/** Pdf/office files are read as bytes from `${rootPath}/${path}` and handed to the review as their extracted text (the listing hash stays over the bytes). */
export function withFsDocumentText<S extends DirectorySource>(source: S, fs: Pick<KnowledgeFs, 'readFile'>, rootPath: string): S & DocumentAwareSource {
    const root = slashPath(rootPath);
    return withDocumentText(source, (path) => fs.readFile(`${root}/${normalizePath(path)}`));
}
