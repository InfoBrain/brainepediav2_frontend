import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { challengePagePath, challengeShareUrl } from "./challengeShare";

describe("challenge share", () => {
  it("builds the same public path for a challenge outside the viewer's profession", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    assert.equal(challengePagePath(id), `/challenges/${id}`);
    assert.equal(
      challengeShareUrl(id, "https://brainepedia.com/"),
      `https://brainepedia.com/challenges/${id}`,
    );
  });
});
