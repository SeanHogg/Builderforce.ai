/**
 * Filing a board by folder NAME — the one form a device and the server share. Used by `POST /creation-session-folders`
 * and by the board sync importer.
 */
import { and, eq, sql } from 'drizzle-orm';
import { creationSessionFolders } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';

export function cleanFolderName(input: unknown): string | null {
  const name = typeof input === 'string' ? input.trim().slice(0, 120) : '';
  return name || null;
}

export interface FolderToEnsure {
  tenantId: number;
  segmentId: string;
  userId: string;
  name: string;
  projectId?: number | null;
}

/** The name of the folder a board is in; null for none. */
export async function folderNameOf(db: Db, { tenantId, folderId }: { tenantId: number; folderId?: string | null }): Promise<string | null> {
  if (!folderId) return null;
  const [folder] = await db.select({ name: creationSessionFolders.name }).from(creationSessionFolders).where(and(
    eq(creationSessionFolders.tenantId, tenantId), eq(creationSessionFolders.id, folderId),
  )).limit(1);
  return folder?.name ?? null;
}

/** The workspace's folder of this name (compared without case), created when it has none. */
export async function ensureCreationSessionFolder(db: Db, input: FolderToEnsure) {
  const { tenantId, segmentId, userId, name, projectId = null } = input;
  const [existing] = await db.select().from(creationSessionFolders).where(and(
    eq(creationSessionFolders.tenantId, tenantId), eq(creationSessionFolders.segmentId, segmentId),
    sql`lower(${creationSessionFolders.name}) = lower(${name})`,
  )).limit(1);
  if (existing) return { folder: existing, created: false };
  const [folder] = await db.insert(creationSessionFolders).values({ tenantId, segmentId, name, projectId, createdBy: userId }).returning();
  return { folder: folder!, created: true };
}
