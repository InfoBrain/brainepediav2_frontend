import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatPublicUtcDateTime, publicFeedText } from "./safeUrl";

const ANNOUNCEMENT = "Public mission challenge: REST API Challenge. Profession: Backend Developer. Mission: Stabilize a High-Traffic Order Service Without Breaking Existing Clients. Starts: 2026-12-17 16:00 UTC. Duration: 240 minutes. Extra XP: 1000. Rewards: .";

describe("public feed text", () => {
  it("shows the stored UTC commencement instead of redacting it as a phone number", () => {
    const text = publicFeedText(ANNOUNCEMENT);
    assert.match(text, /Starts: 17 December 2026 at 16:00 UTC/);
    assert.doesNotMatch(text, /\[private\]/);
    assert.doesNotMatch(text, /Rewards:/);
  });

  it("keeps an unzoned clock in UTC and converts an explicit offset", () => {
    assert.equal(formatPublicUtcDateTime("2026-12-17 16:00"), "17 December 2026 at 16:00 UTC");
    assert.equal(formatPublicUtcDateTime("2026-12-17T17:00:00+01:00"), "17 December 2026 at 16:00 UTC");
  });

  it("still redacts email addresses and phone numbers", () => {
    const text = publicFeedText("Email ada@example.com or call +1 (415) 555-0199 before 2026-12-17 16:00 UTC.");
    assert.match(text, /\[private\]/);
    assert.doesNotMatch(text, /ada@example.com/);
    assert.doesNotMatch(text, /555-0199/);
    assert.match(text, /17 December 2026 at 16:00 UTC/);
  });

  it("keeps a real rewards sentence and drops an empty one", () => {
    assert.match(publicFeedText("Extra XP: 40. Rewards: Badge: Night Shift."), /Rewards: Badge: Night Shift/);
    assert.equal(publicFeedText("Extra XP: 1000. Rewards: ."), "Extra XP: 1000.");
    assert.equal(publicFeedText("Extra XP: 1000. Rewards:"), "Extra XP: 1000.");
  });
});
