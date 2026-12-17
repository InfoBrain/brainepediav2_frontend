import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DASHBOARD_CHALLENGE_PREVIEW, previewChallenges } from "./challengePreview";

describe("dashboard challenge preview", () => {
  it("keeps only the recent preview and leaves the rest for the full page", () => {
    const challenges = ["a", "b", "c", "d", "e"];
    assert.equal(DASHBOARD_CHALLENGE_PREVIEW, 3);
    assert.deepEqual(previewChallenges(challenges), ["a", "b", "c"]);
    assert.deepEqual(previewChallenges(challenges.slice(0, 2)), ["a", "b"]);
  });
});
