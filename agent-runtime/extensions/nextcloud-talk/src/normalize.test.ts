import { describe, expect, it } from "vitest";
import { looksLikeNextcloudTalkTargetId } from "./normalize.js";

describe("looksLikeNextcloudTalkTargetId", () => {
  it.each(["nextcloud-talk:a", "NC-Talk:a", "nc:a", " nc:a ", "abcd1234", " ABCD1234 "])(
    "regression: accepts %j",
    (raw) => {
      expect(looksLikeNextcloudTalkTargetId(raw)).toBe(true);
    },
  );

  it.each(["", "   ", "abc1234", "room:abcd1234", "general chat"])(
    "regression: rejects %j",
    (raw) => {
      expect(looksLikeNextcloudTalkTargetId(raw)).toBe(false);
    },
  );
});
