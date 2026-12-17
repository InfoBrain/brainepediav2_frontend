import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countdownParts } from "./challengeClock";

describe("challenge countdown", () => {
  it("counts down from a UTC timestamp without using the refresh clock as the deadline", () => {
    const now = Date.parse("2026-07-01T08:00:00.000Z");
    const parts = countdownParts("2026-07-03T10:30:00", now);
    assert.deepEqual(parts, { days: 2, hours: 2, minutes: 30, seconds: 0 });
  });

  it("keeps leftover seconds so the same minute still changes", () => {
    const now = Date.parse("2026-07-01T08:00:18.000Z");
    const parts = countdownParts("2026-07-01T08:18:42", now);
    assert.deepEqual(parts, { days: 0, hours: 0, minutes: 18, seconds: 24 });
  });

  it("ticks when the clock advances one second", () => {
    const target = "2026-07-01T10:00:00Z";
    const first = countdownParts(target, Date.parse("2026-07-01T09:59:18.400Z"));
    const next = countdownParts(target, Date.parse("2026-07-01T09:59:19.400Z"));
    assert.equal(first.minutes, 0);
    assert.equal(next.minutes, 0);
    assert.equal(first.seconds, 41);
    assert.equal(next.seconds, 40);
  });

  it("honors an explicit offset instead of treating it as a second UTC shift", () => {
    const now = Date.parse("2026-07-01T08:00:18.000Z");
    const parts = countdownParts("2026-07-01T09:18:42+01:00", now);
    assert.deepEqual(parts, { days: 0, hours: 0, minutes: 18, seconds: 24 });
  });

  it("clamps a passed closing time to zero", () => {
    const parts = countdownParts("2026-07-01T08:00:00Z", Date.parse("2026-07-01T08:00:05Z"));
    assert.deepEqual(parts, { days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});
