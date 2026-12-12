/**
 * App detection's coded notes (`DetectionNote`: a code and its params) as the positional arguments their sentence takes,
 * in the order the sentence uses them (`{0}`, `{1}`…). The code → params mapping lives HERE, once; each host supplies only
 * its translator and a sentence per code (the editor: `vscode.l10n.t("… {0} …", ...args)`; the web: the catalog key
 * `composerCommands.notes.<code>` with the same `{0}`, `{1}`… placeholders).
 */
import type { DetectionNote, DetectionNoteCode } from "@builderforce/app-detect";

const list = (items: readonly string[]): string => items.join(", ");

const CODES: Record<DetectionNoteCode, true> = {
  "db-engine-as-postgres": true, "db-provider-dropped": true, "db-engine-unsupported": true, "compose-postgres-is-db": true,
  "compose-postgres-no-migration": true, "queue-as-native": true, "binding-unsupported": true, "port-moved": true,
  "cron-no-backend": true, "cron-scheduled-route": true, "vars-unset": true, "service-no-command": true, "frontend-no-credentials": true,
  "training-as-python": true, "worker-own-command": true, "container-needs-docker": true, "secrets-to-vault": true,
  "domains-dropped": true, "ingress-api-backend": true, "ingress-not-inferred": true, "ingress-proxy-rewrites": true,
  "ingress-ambiguous": true, "manifest-service-unreadable": true, "manifest-env-differs": true, "manifest-runtime-unknown": true,
  "manifest-readiness-query": true, "manifest-resource-unmapped": true, "manifest-jobs-unmapped": true, "manifest-ingress-unmapped": true,
  "manifest-invalid-json": true, "manifest-not-object": true, "manifest-unsupported-version": true, "compose-package-unreadable": true,
  "compose-no-services": true, "compose-context-outside": true, "compose-no-image": true, "compose-image-unsupported": true,
  "compose-image-resource": true, "detector-failed": true,
};

/** Every note code (a new code in app-detect fails the type check until it is listed), so a host's catalog can be checked to word each one. */
export const DETECTION_NOTE_CODES = Object.keys(CODES) as DetectionNoteCode[];

/** The positional arguments of a note's sentence. */
export function detectionNoteArgs(note: DetectionNote): string[] {
  const s = String;
  switch (note.code) {
    case "db-engine-as-postgres": return [note.params.engine];
    case "db-provider-dropped": return [note.params.provider];
    case "db-engine-unsupported": return [note.params.engine];
    case "compose-postgres-is-db": return [note.params.id, note.params.image];
    case "compose-postgres-no-migration": return [note.params.id];
    case "queue-as-native": return [note.params.binding, note.params.id];
    case "binding-unsupported": return [note.params.kind, note.params.binding];
    case "port-moved": return [note.params.service, s(note.params.wanted), s(note.params.port), note.params.command];
    case "cron-no-backend": return [note.params.schedules.join("; ")];
    case "cron-scheduled-route": return [note.params.path, note.params.service];
    case "vars-unset": return [list(note.params.names)];
    case "service-no-command": return [note.params.service];
    case "frontend-no-credentials": return [note.params.service, list(note.params.resources)];
    case "training-as-python": return [note.params.service];
    case "worker-own-command": return [note.params.service, note.params.command];
    case "container-needs-docker": return [note.params.service];
    case "secrets-to-vault": return [list(note.params.names)];
    case "domains-dropped": return [list(note.params.domains)];
    case "ingress-api-backend": return [note.params.path, note.params.backend, note.params.frontend];
    case "ingress-not-inferred": return [note.params.backend, note.params.path, note.params.frontend];
    case "ingress-proxy-rewrites": return [note.params.file, note.params.path, note.params.frontend, note.params.backend];
    case "ingress-ambiguous": return [note.params.path, list(note.params.frontends), list(note.params.backends)];
    case "manifest-service-unreadable": return [note.params.service];
    case "manifest-env-differs": return [note.params.name];
    case "manifest-runtime-unknown": return [note.params.service, note.params.runtime];
    case "manifest-readiness-query": return [note.params.service];
    case "manifest-resource-unmapped": return [note.params.id, note.params.type];
    case "manifest-jobs-unmapped": return [];
    case "manifest-ingress-unmapped": return [];
    case "manifest-invalid-json": return [note.params.file, note.params.error];
    case "manifest-not-object": return [note.params.file];
    case "manifest-unsupported-version": return [note.params.file, s(note.params.version)];
    case "compose-package-unreadable": return [note.params.path, note.params.error];
    case "compose-no-services": return [note.params.file];
    case "compose-context-outside": return [note.params.file, note.params.service];
    case "compose-no-image": return [note.params.file, note.params.service];
    case "compose-image-unsupported": return [note.params.file, note.params.service, note.params.image];
    case "compose-image-resource": return [note.params.file, note.params.service, note.params.image, note.params.type];
    case "detector-failed": return [note.params.detector, note.params.error];
  }
}
