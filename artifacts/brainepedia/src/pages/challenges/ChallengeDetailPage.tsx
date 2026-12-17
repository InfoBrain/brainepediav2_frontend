import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { api } from "@/lib/api";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { USER_NAV } from "@/lib/userNav";
import { MissionChallengePanel, normalizeChallenge, type ChallengeCard } from "@/components/dashboard/MissionChallengePanel";

export default function ChallengeDetailPage() {
  const params = useParams<{ challengeId: string }>();
  const challengeId = params.challengeId || "";
  const [challenge, setChallenge] = useState<ChallengeCard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!challengeId) return;
    let cancelled = false;
    api.publicChallenges.get(challengeId).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error || "This challenge is not available.");
        return;
      }
      setChallenge(normalizeChallenge(res.data));
    });
    return () => { cancelled = true; };
  }, [challengeId]);

  return (
    <DashboardShell title="Challenge" nav={USER_NAV} theme="user">
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Link href="/user/dashboard" className="text-sm font-bold text-[#7d4ccc]">Back to dashboard</Link>
        {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!error && !challenge && <p className="text-sm text-[#70798d]">Loading challenge…</p>}
        {challenge && (
          <>
            <MissionChallengePanel challenges={[challenge]} />
            {challenge.instructions && (
              <section className="rounded-2xl border border-[#e6e8ef] bg-white p-5 text-sm leading-6 text-[#182137]">
                <h2 className="mb-2 font-extrabold">Challenge instructions</h2>
                <p className="whitespace-pre-wrap">{challenge.instructions}</p>
              </section>
            )}
          </>
        )}
      </div>
    </DashboardShell>
  );
}
