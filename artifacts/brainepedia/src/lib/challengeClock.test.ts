import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countdownParts } from "./challengeClock";

describe("challenge countdown", () => {
  it("counts down from a UTC timestamp without using the refresh clock as the deadline", () => {
    const now = Date.parse("2026-07-01T08:00:00.000Z");
    const parts = countdownParts("2026-07-03T10:30:00", now);
    assert.deepEqual(parts, { days: 2, hours: 2, minutes: 30 });
  });
});
