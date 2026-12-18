import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Flag, Loader2, Share2 } from "lucide-react";
import { api } from "@/lib/api";
import { getUserId } from "@/lib/auth";
import { parseUtcInstant } from "@/lib/aiCredits";
import { countdownParts, padCountdown } from "@/lib/challengeClock";
import { previewChallenges } from "@/lib/challengePreview";
import { challengePagePath, challengeShareUrl } from "@/lib/challengeShare";
import { Button } from "@/components/ui/button";

export type ChallengeCard = {
  id: string;
  title: string;
  profession: string;
  mission: string;
  problemNodeId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  durationMinutes: number;
  extraXp: number;
  originalMissionXp: number;
  additionalRewards: string;
  instructions: string;
  status: string;
  participationStatus: string;
  experienceSessionId: string;
};

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

export function normalizeChallenge(raw: unknown): ChallengeCard | null {
  const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = text(item.publicMissionChallengeId ?? item.PublicMissionChallengeId);
  if (!id) return null;
  return {
    id,
    title: text(item.title ?? item.Title) || "Mission challenge",
    profession: text(item.professionName ?? item.ProfessionName),
    mission: text(item.missionTitle ?? item.MissionTitle),
    problemNodeId: text(item.problemNodeId ?? item.ProblemNodeId),
    startsAtUtc: text(item.startsAtUtc ?? item.StartsAtUtc),
    endsAtUtc: text(item.endsAtUtc ?? item.EndsAtUtc),
    durationMinutes: Number(item.durationMinutes ?? item.DurationMinutes ?? 0) || 0,
    extraXp: Number(item.extraXp ?? item.ExtraXp ?? 0) || 0,
    originalMissionXp: Number(item.originalMissionXp ?? item.OriginalMissionXp ?? 0) || 0,
    additionalRewards: text(item.additionalRewards ?? item.AdditionalRewards),
    instructions: text(item.instructions ?? item.Instructions),
    status: text(item.status ?? item.Status),
    participationStatus: text(item.participationStatus ?? item.ParticipationStatus) || "NotStarted",
    experienceSessionId: text(item.experienceSessionId ?? item.ExperienceSessionId),
  };
}

export function readChallenges(payload: unknown): ChallengeCard[] {
  const root = Array.isArray(payload) ? payload : (payload as { items?: unknown; Items?: unknown } | null);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray((root as { items?: unknown })?.items)
      ? (root as { items: unknown[] }).items
      : Array.isArray((root as { Items?: unknown })?.Items)
        ? (root as { Items: unknown[] }).Items
        : [];
  return list.map(normalizeChallenge).filter((item): item is ChallengeCard => Boolean(item));
}

function sessionIdFrom(payload: unknown): string {
  const item = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  return text(item.experienceSessionId ?? item.ExperienceSessionId ?? item.id ?? item.Id);
}

function formatChallengeInstant(value: string): string {
  if (!value) return "—";
  const date = parseUtcInstant(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export function MissionChallengePanel({ challenges, preview = false }: { challenges: ChallengeCard[]; preview?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      setNow(Date.now());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (challenges.length === 0) return null;
  const visible = preview ? previewChallenges(challenges) : challenges;

  return (
    <section className="rounded-2xl border border-[#e6e8ef] dark:border-white/10 bg-white dark:bg-[#0d1119] p-5 shadow-[0_8px_24px_rgba(28,33,54,0.04)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-[#182137] dark:text-white">Mission challenges</h2>
        <span className="text-xs font-bold text-[#70798d] dark:text-white/50">
          {preview && challenges.length > visible.length ? `${visible.length} of ${challenges.length}` : `${challenges.length} published`}
        </span>
      </div>
      <div className="space-y-3">
        {visible.map((challenge) => (
          <ChallengeRow key={challenge.id} challenge={challenge} now={now} />
        ))}
      </div>
      {preview && (
        <div className="mt-3">
          <Link href="/challenges" className="inline-flex h-9 items-center rounded-lg bg-[#7d4ccc] px-3 text-sm font-bold text-white">
            All mission challenges
          </Link>
        </div>
      )}
    </section>
  );
}

function ChallengeRow({ challenge, now }: { challenge: ChallengeCard; now: number }) {
  const [, navigate] = useLocation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [upgrade, setUpgrade] = useState(false);
  const [copied, setCopied] = useState(false);
  const challengePath = challengePagePath(challenge.id);

  const shareChallenge = async () => {
    const url = challengeShareUrl(challenge.id, window.location.origin);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: challenge.title, url });
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const started = Boolean(challenge.experienceSessionId) && challenge.participationStatus === "InProgress";
  const finished = challenge.participationStatus === "Completed" || challenge.participationStatus === "Expired" || challenge.status === "Completed";
  const startMs = challenge.startsAtUtc ? parseUtcInstant(challenge.startsAtUtc).getTime() : Number.NaN;
  const beforeStart = Number.isFinite(startMs) && now < startMs;
  const target = beforeStart ? challenge.startsAtUtc : challenge.endsAtUtc;
  const parts = countdownParts(target, now);
  const label = beforeStart ? "Starts in" : finished ? "Ended" : "Ends in";

  const startMission = async () => {
    const userId = getUserId();
    if (!userId || !challenge.problemNodeId) return;
    setPending(true);
    setError("");
    setUpgrade(false);
    const res = await api.experienceSessions.start({
      userId,
      problemNodeId: challenge.problemNodeId,
      publicMissionChallengeId: challenge.id,
    });
    setPending(false);
    if (!res.ok) {
      const message = res.error || "Unable to start this mission.";
      setError(message);
      if (res.status === 403 || /upgrade|limit|subscription/i.test(message)) setUpgrade(true);
      return;
    }
    const sessionId = sessionIdFrom(res.data) || challenge.experienceSessionId;
    if (sessionId) navigate(`/app/session/${encodeURIComponent(sessionId)}/workspace`);
  };

  return (
    <article className="rounded-xl border border-[#e6e8ef] dark:border-white/10 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f5f0fc] text-[#7d4ccc]">
          <Flag className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-extrabold text-[#182137] dark:text-white">{challenge.title}</h3>
          <p className="mt-1 text-xs text-[#70798d] dark:text-white/55">{challenge.profession} · {challenge.mission}</p>
          <p className="mt-1 text-xs text-[#70798d] dark:text-white/55">
            Starts {formatChallengeInstant(challenge.startsAtUtc)} · {challenge.durationMinutes} minutes · Extra XP {challenge.extraXp.toLocaleString()}
          </p>
          {challenge.additionalRewards && <p className="mt-1 text-xs text-[#182137] dark:text-white/80">Rewards: {challenge.additionalRewards}</p>}
          <p className="mt-2 flex flex-wrap items-baseline text-sm text-[#182137] dark:text-white" data-challenge-countdown={label}>
            <span className="whitespace-nowrap">{label}&nbsp;</span>
            <span className="whitespace-nowrap"><strong>{padCountdown(parts.days)} Days</strong>{" : "}</span>
            <span className="whitespace-nowrap"><strong>{padCountdown(parts.hours)} Hours</strong>{" : "}</span>
            <span className="whitespace-nowrap"><strong>{padCountdown(parts.minutes)} Minutes</strong>{" : "}</span>
            <strong className="whitespace-nowrap">{padCountdown(parts.seconds)} Seconds</strong>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {beforeStart && (
              <Link href={challengePath} className="inline-flex h-9 items-center rounded-lg bg-[#7d4ccc] px-3 text-sm font-bold text-white">
                View Challenge
              </Link>
            )}
            {!beforeStart && started && (
              <Link href={`/app/session/${encodeURIComponent(challenge.experienceSessionId)}/workspace`} className="inline-flex h-9 items-center rounded-lg bg-[#7d4ccc] px-3 text-sm font-bold text-white">
                Continue Mission
              </Link>
            )}
            {!beforeStart && !started && !finished && (
              <Button type="button" size="sm" disabled={pending} onClick={() => void startMission()} className="bg-[#7d4ccc] text-white hover:bg-[#6538ad]">
                {pending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                Start Mission
              </Button>
            )}
            {finished && <span className="text-sm font-bold text-[#168a68]">Completed / expired</span>}
            <Link href={challengePath} className="text-sm font-bold text-[#7d4ccc]">Details</Link>
            <button type="button" onClick={() => void shareChallenge()} className="inline-flex items-center gap-1 text-sm font-bold text-[#7d4ccc]">
              <Share2 className="h-3.5 w-3.5" />
              {copied ? "Link copied" : "Share"}
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          {upgrade && <Link href="/user/subscription" className="mt-1 inline-flex text-xs font-bold text-[#7d4ccc]">Upgrade to keep starting missions</Link>}
        </div>
      </div>
    </article>
  );
}
