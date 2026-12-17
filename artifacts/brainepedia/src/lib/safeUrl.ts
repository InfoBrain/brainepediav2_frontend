const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAbsoluteHttpUrl(value: string | null | undefined): boolean {
  if (!value || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!isAbsoluteHttpUrl(value)) return null;
  return value!.trim();
}

export function isGuid(value: string | null | undefined): boolean {
  return Boolean(value && GUID_PATTERN.test(value.trim()));
}

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const UTC_DATE_PATTERN = /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?(?:\s*UTC)?\b/gi;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function isRealUtcDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

function stampUtc(year: number, month: number, day: number, hour: number, minute: number, hasTime: boolean): string {
  const date = `${day} ${MONTHS[month - 1]} ${year}`;
  if (!hasTime) return `${date} UTC`;
  return `${date} at ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} UTC`;
}

/** Prints a stored commencement clock in UTC. Unzoned values stay on that clock instead of shifting into local time. */
export function formatPublicUtcDateTime(token: string): string {
  const raw = token.trim().replace(/\s*UTC$/i, "");
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  if (zoned) {
    const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return token;
    return stampUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), true);
  }

  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) return token;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hasTime = match[4] != null;
  const hour = hasTime ? Number(match[4]) : 0;
  const minute = hasTime ? Number(match[5]) : 0;
  if (!isRealUtcDate(year, month, day) || hour > 23 || minute > 59) return token;
  return stampUtc(year, month, day, hour, minute, hasTime);
}

function omitEmptyRewardsSuffix(value: string): string {
  return value.replace(/\s*Rewards:\s*\.?\s*$/g, "").replace(/[ \t]+$/g, "");
}

/** Redacts contact details the public feed is not allowed to show. Commencement dates stay public. */
export function publicFeedText(value: string | null | undefined): string {
  if (!value) return "";
  EMAIL_PATTERN.lastIndex = 0;
  PHONE_PATTERN.lastIndex = 0;
  UTC_DATE_PATTERN.lastIndex = 0;
  const dates: string[] = [];
  const shielded = omitEmptyRewardsSuffix(value).replace(UTC_DATE_PATTERN, (match) => {
    const readable = formatPublicUtcDateTime(match);
    if (readable === match) return match;
    const token = `\u0000D${dates.length}\u0000`;
    dates.push(readable);
    return token;
  });
  const redacted = shielded
    .replace(EMAIL_PATTERN, "[private]")
    .replace(PHONE_PATTERN, "[private]");
  return redacted.replace(/\u0000D(\d+)\u0000/g, (_, index) => dates[Number(index)] ?? "");
}

export function clampPageSize(size?: number): number {
  const n = size ?? 20;
  if (!Number.isFinite(n)) return 20;
  return Math.min(50, Math.max(1, Math.trunc(n)));
}

export function formatFeedDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function employmentLabel(value: string | null | undefined): string {
  const labels: Record<string, string> = {
    FullTime: "Full time",
    PartTime: "Part time",
    Contract: "Contract",
    Internship: "Internship",
    Freelance: "Freelance",
  };
  if (!value) return "";
  return labels[value] ?? value;
}

export function experienceLabel(value: string | null | undefined): string {
  const labels: Record<string, string> = {
    Entry: "Entry",
    Junior: "Junior",
    Mid: "Mid",
    Senior: "Senior",
    Lead: "Lead",
  };
  if (!value) return "";
  return labels[value] ?? value;
}

export function compatibilityLevelLabel(value: string | null | undefined): string {
  const labels: Record<string, string> = {
    NeedsDevelopment: "Needs development",
    PartiallyCompatible: "Partially compatible",
    Compatible: "Compatible",
    HighlyCompatible: "Highly compatible",
  };
  if (!value) return "";
  return labels[value] ?? value;
}
