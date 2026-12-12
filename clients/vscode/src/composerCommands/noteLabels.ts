import * as vscode from "vscode";
import type { DetectionNote } from "@builderforce/app-detect";
import { detectionNoteArgs } from "@builderforce/composer-commands";
import type { KitIssue } from "@builderforce/ide-templates/kits";

/**
 * The packages' coded findings, worded in the editor's language (`vscode.l10n`): a starter
 * kit's issues (`composeKit` → `KitIssue`) and app detection's notes and warnings
 * (`emitManifest` / `detectApp` → `DetectionNote`). One key per code; the packages derive
 * the English sentence (`noteMessages`) for hosts that do not localize. A note's code → positional
 * arguments mapping is the composer-commands package's (`detectionNoteArgs`), shared with the web:
 * this file words each code and nothing else.
 */

const list = (items: readonly string[]): string => items.join(", ");

export function kitIssueText(issue: KitIssue): string {
  const t = vscode.l10n.t;
  switch (issue.code) {
    case "unknown-kit": {
      const p = issue.params;
      return t("Unknown starter kit \"{0}\". Use <frontend>-<backend>, a frontend alone, or an agent kit. Named kits: {1}. Frontends: {2}. Backends: {3}. Agent kits: {4}.",
        p.kit, list(p.namedKits), list(p.frontends), list(p.backends), list(p.agentKits));
    }
    case "unknown-extra": return t("Unknown extra \"{0}\". Extras: {1}.", issue.params.extra, list(issue.params.extras));
    case "missing-requirement": {
      const kind = issue.params.kind === "frontend" ? t("frontend") : issue.params.kind === "backend" ? t("backend") : t("extra");
      return t("\"{0}\" needs a {1} part in the kit.", issue.params.part, kind);
    }
    case "path-conflict": return t("File \"{0}\" comes from both \"{1}\" and \"{2}\"; kept \"{1}\"'s.", issue.params.key, issue.params.kept, issue.params.dropped);
    case "service-conflict": return t("Service \"{0}\" comes from both \"{1}\" and \"{2}\"; kept \"{1}\"'s.", issue.params.key, issue.params.kept, issue.params.dropped);
    case "resource-conflict": return t("Resource \"{0}\" comes from both \"{1}\" and \"{2}\"; kept \"{1}\"'s.", issue.params.key, issue.params.kept, issue.params.dropped);
    case "capability-conflict": return t("Capability \"{0}\" is configured by both \"{1}\" and \"{2}\"; kept \"{1}\"'s. Choose one of them.", issue.params.key, issue.params.kept, issue.params.dropped);
    case "unknown-service": return t("\"{0}\" adds to service \"{1}\", which no part in this kit declares.", issue.params.part, issue.params.service);
    case "agent-conflict": return t("Agent \"{0}\" already exists in the project with different content, so \"{1}\" was not added.", issue.params.key, issue.params.dropped);
  }
}

function noteBody(note: DetectionNote): string {
  const t = vscode.l10n.t;
  const a = detectionNoteArgs(note);
  switch (note.code) {
    case "db-engine-as-postgres": return t("The {0} database is written as a postgres resource: the target picks its host (PGlite in the browser).", ...a);
    case "db-provider-dropped": return t("The database provider \"{0}\" is not part of the manifest: the target picks its host.", ...a);
    case "db-engine-unsupported": return t("The {0} database is not expressible in manifest v1 (postgres only), so no database resource was written.", ...a);
    case "compose-postgres-is-db": return t("The compose service \"{0}\" ({1}) is the database, written as \"db\".", ...a);
    case "compose-postgres-no-migration": return t("The compose postgres \"{0}\" has no migration step: run your migrations against it yourself.", ...a);
    case "queue-as-native": return t("The queue binding {0} is written as a native queue (\"{1}\"): the browser runtime runs queues on a redis resource.", ...a);
    case "binding-unsupported": return t("The {0} binding {1} is not expressible in manifest v1.", ...a);
    case "port-moved": return t("Service \"{0}\" also wanted port {1}, so it was given {2}: tell its command ({3}).", ...a);
    case "cron-no-backend": return t("The cron schedules ({0}) have no backend service to invoke, so no job was written.", ...a);
    case "cron-scheduled-route": return t("Each cron job invokes GET {0} on \"{1}\": a Cloudflare scheduled handler needs a route — `wrangler dev --test-scheduled` serves it; elsewhere the app must.", ...a);
    case "vars-unset": return t("Variables with no value are not written: {0}.", ...a);
    case "service-no-command": return t("Service \"{0}\" has no dev or start command, so it was left out.", ...a);
    case "frontend-no-credentials": return t("Frontend \"{0}\" never receives credentials, so it does not use {1}.", ...a);
    case "training-as-python": return t("Training service \"{0}\" is written as a python service that is ready once started (manifest v1 has no training type).", ...a);
    case "worker-own-command": return t("Worker \"{0}\" runs through its own command ({1}); the browser runtime has no workerd.", ...a);
    case "container-needs-docker": return t("Container \"{0}\" needs a docker runtime, which the browser runtime does not have.", ...a);
    case "secrets-to-vault": return t("Secrets are never written to the file: set {0} in the vault.", ...a);
    case "domains-dropped": return t("Domains are not part of manifest v1: {0}.", ...a);
    case "ingress-api-backend": return t("Ingress sends {0} to \"{1}\" and everything else to \"{2}\": the backend must serve its routes under {0}; edit the ingress routes if it does not.", ...a);
    case "ingress-not-inferred": return t("No ingress was written: nothing shows that \"{0}\" serves its routes under {1} or that \"{2}\"'s dev server forwards {1} to it unchanged. If \"{2}\" calls \"{0}\" by a relative path, add an ingress route for it.", ...a);
    case "ingress-proxy-rewrites": return t("No ingress was written: {0} forwards {1} to the backend with the path rewritten, and the runtime's ingress passes the path through unchanged. If \"{2}\" calls \"{3}\" by a relative path, add an ingress route the backend serves as written.", ...a);
    case "ingress-ambiguous": return t("No ingress was written: routing {0} needs exactly one frontend and one backend with a port, and this app has frontends ({1}) and backends ({2}). If one calls another by a relative path, add the ingress routes by hand.", ...a);
    case "manifest-service-unreadable": return t("service \"{0}\" has no runtime or command and was not read", ...a);
    case "manifest-env-differs": return t("env {0} differs between services; the first value is kept", ...a);
    case "manifest-runtime-unknown": return t("service \"{0}\" runs on \"{1}\", which the blueprint has no kind for; it is read as node", ...a);
    case "manifest-readiness-query": return t("service \"{0}\": readiness \"query\" has no blueprint form", ...a);
    case "manifest-resource-unmapped": return t("resource \"{0}\" ({1}) has no blueprint field; the runtime reads it from the manifest", ...a);
    case "manifest-jobs-unmapped": return t("jobs have no blueprint field; the runtime reads them from the manifest");
    case "manifest-ingress-unmapped": return t("ingress has no blueprint field; the runtime reads it from the manifest");
    case "manifest-invalid-json": return t("{0} is not valid JSON and was ignored: {1}", ...a);
    case "manifest-not-object": return t("{0} is not a JSON object and was ignored", ...a);
    case "manifest-unsupported-version": return t("{0} has unsupported version {1} and was ignored", ...a);
    case "compose-package-unreadable": return t("{0} could not be read: {1}", ...a);
    case "compose-no-services": return t("{0}: no services section could be read", ...a);
    case "compose-context-outside": return t("{0} service \"{1}\": its build context is outside the repository and was not read", ...a);
    case "compose-no-image": return t("{0} service \"{1}\": no image and no build context", ...a);
    case "compose-image-unsupported": return t("{0} service \"{1}\": image \"{2}\" is not supported by the browser runtime", ...a);
    case "compose-image-resource": return t("{0} service \"{1}\": image \"{2}\" is a {3} resource, which the blueprint has no field for — the manifest declares it", ...a);
    case "detector-failed": return t("detector {0} failed: {1}", ...a);
  }
}

export function detectionNoteText(note: DetectionNote): string {
  const body = noteBody(note);
  return note.source ? vscode.l10n.t("{0}: {1}", note.source, body) : body;
}
