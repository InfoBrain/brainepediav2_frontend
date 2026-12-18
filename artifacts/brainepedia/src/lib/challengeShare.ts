/** Public challenge path. Any signed-in user can open or share it, whatever their profession. */
export function challengePagePath(challengeId: string): string {
  return `/challenges/${encodeURIComponent(challengeId.trim())}`;
}

export function challengeShareUrl(challengeId: string, origin: string): string {
  const root = origin.replace(/\/$/, "");
  return `${root}${challengePagePath(challengeId)}`;
}
