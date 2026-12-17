import { useEffect, useState } from "react";
import { Link } from "wouter";
import { api } from "@/lib/api";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { USER_NAV } from "@/lib/userNav";
import { MissionChallengePanel, readChallenges, type ChallengeCard } from "@/components/dashboard/MissionChallengePanel";

export default function MissionChallengesPage() {
  const [challenges, setChallenges] = useState<ChallengeCard[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.publicChallenges.current().then((res) => {
      if (cancelled) return;
      setChallenges(res.ok ? readChallenges(res.data) : []);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <DashboardShell title="Mission challenges" nav={USER_NAV} theme="user">
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Link href="/user/dashboard" className="text-sm font-bold text-[#7d4ccc]">Back to dashboard</Link>
        {challenges === null && <p className="text-sm text-[#70798d] dark:text-white/50">Loading mission challenges…</p>}
        {challenges !== null && challenges.length === 0 && (
          <p className="rounded-2xl border border-[#e6e8ef] bg-white p-5 text-sm text-[#70798d] dark:border-white/10 dark:bg-[#0d1119] dark:text-white/50">
            No mission challenges right now.
          </p>
        )}
        {challenges !== null && challenges.length > 0 && <MissionChallengePanel challenges={challenges} />}
      </div>
    </DashboardShell>
  );
}
