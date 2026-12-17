import { parseUtcInstant } from "./aiCredits";

export type CountdownParts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

const ZERO_PARTS: CountdownParts = { days: 0, hours: 0, minutes: 0, seconds: 0 };

/** Remaining time until a UTC commencement or closing instant. Recomputed from the timestamps, not a local decrement. */
export function countdownParts(targetIso: string, nowMs: number): CountdownParts {
  const target = parseUtcInstant(targetIso).getTime();
  if (Number.isNaN(target)) return ZERO_PARTS;
  const totalSeconds = Math.max(0, Math.floor((target - nowMs) / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export function padCountdown(value: number): string {
  return String(Math.max(0, value)).padStart(2, "0");
}
