import { parseUtcInstant } from "./aiCredits";

export type CountdownParts = {
  days: number;
  hours: number;
  minutes: number;
};

export function countdownParts(targetIso: string, nowMs: number): CountdownParts {
  const target = parseUtcInstant(targetIso).getTime();
  if (Number.isNaN(target)) return { days: 0, hours: 0, minutes: 0 };
  const totalMinutes = Math.max(0, Math.floor((target - nowMs) / 60000));
  return {
    days: Math.floor(totalMinutes / 1440),
    hours: Math.floor((totalMinutes % 1440) / 60),
    minutes: totalMinutes % 60,
  };
}

export function padCountdown(value: number): string {
  return String(Math.max(0, value)).padStart(2, "0");
}
