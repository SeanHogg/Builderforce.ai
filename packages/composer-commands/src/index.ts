/**
 * The composer command catalogue and the host-agnostic executors, over the `ComposerWorkspacePort`.
 * The registry, parser, dispatch and the in-page host are brain-embedded's (`composerCommands`); the
 * in-memory port tests share is the `./testing` subpath.
 */
export * from "./entries";
export type { ComposerCommandText, LocLabels } from "./labels";
export {
  chooseFolder,
  inFolder,
  launchFollowUp,
  TargetExistsError,
} from "./workspacePort";
export type { ComposerWorkspacePort, LaunchFollowUpText, PathKind, WorkspaceFolderRef } from "./workspacePort";
export { WriteRefusedError, writeRefusedMapper, writeRefusedReply } from "./writeContainment";
export type { WriteRefusal, WriteRefusalReason } from "./writeContainment";
export { checkKitWrites, classifyKitFiles, readKitFile, UNREADABLE, writeKitFiles } from "./kitFiles";
export type { KitFileClasses, KitWriteResult } from "./kitFiles";
export { starterKitExecutor } from "./starterKit";
export type { StarterKitDeps, StarterKitText } from "./starterKit";
export {
  findFolderManifest,
  LEGACY_MANIFEST_FILES,
  MANIFEST_FILE,
  MANIFEST_PATH,
  MANIFEST_READ_ORDER,
  WORKSPACE_DIR,
} from "./manifestLocation";
export type { FolderManifest } from "./manifestLocation";
export { APP_MANIFEST_SCHEMA_URL, hasStaleSchema, withoutStaleSchema } from "./manifestSchema";
export { legacyManifestAction, manifestMoveExecutor, staleSchemaAction } from "./manifestMove";
export type { ManifestMoveDeps } from "./manifestMove";
export { manifestInitExecutor } from "./manifestInit";
export type { DetectedManifest, DetectManifest, ManifestInitDeps, ReadFolderFiles, ShowManifest } from "./manifestInit";
export { detectWorkspaceManifest } from "./detectManifest";
export { LOC_TOP_DIRS, LOC_TOP_FILES, locExecutor } from "./loc";
export type { LocDeps, LocMeasurement } from "./loc";
