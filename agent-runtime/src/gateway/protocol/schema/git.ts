import { Type } from "@sinclair/typebox";
import {
  GIT_COMMIT_MESSAGE_MAX_LENGTH,
  GIT_REMOTE_NAME_PATTERN,
} from "../../../sessions/worktree-limits.js";
import { NonEmptyString } from "./primitives.js";

// Clients only ever name the session; the worktree path always comes from the stored entry.

export const GitDiffParamsSchema = Type.Object(
  {
    key: NonEmptyString,
  },
  { additionalProperties: false },
);

export const GitCommitPushParamsSchema = Type.Object(
  {
    key: NonEmptyString,
    message: Type.String({ minLength: 1, maxLength: GIT_COMMIT_MESSAGE_MAX_LENGTH }),
    remote: Type.Optional(Type.String({ pattern: GIT_REMOTE_NAME_PATTERN })),
  },
  { additionalProperties: false },
);
