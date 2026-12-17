/** Dashboard shows a short preview. The full list lives on its own page. */
export const DASHBOARD_CHALLENGE_PREVIEW = 3;

export function previewChallenges<T>(challenges: readonly T[], limit = DASHBOARD_CHALLENGE_PREVIEW): T[] {
  if (!Number.isFinite(limit) || limit < 1) return [];
  return challenges.slice(0, Math.trunc(limit));
}
