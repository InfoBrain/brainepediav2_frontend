import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { ADMIN_NAV } from "@/lib/adminNav";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApiFeedback } from "@/hooks/useApiFeedback";

type Option = { id: string; name: string };
type ChallengeRow = {
  id: string;
  title: string;
  status: string;
  profession: string;
  mission: string;
  startsAtUtc: string;
  extraXp: number;
};

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function optionsFrom(payload: unknown, idKeys: string[], nameKeys: string[]): Option[] {
  const root = payload as { items?: unknown; data?: unknown; Items?: unknown } | unknown[] | null;
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root && (root as { items?: unknown }).items) ? (root as { items: unknown[] }).items
    : Array.isArray(root && (root as { data?: unknown }).data) ? (root as { data: unknown[] }).data
    : Array.isArray(root && (root as { Items?: unknown }).Items) ? (root as { Items: unknown[] }).Items
    : [];
  return list.map((raw) => {
    const item = raw as Record<string, unknown>;
    const id = idKeys.map((key) => text(item[key])).find(Boolean) || "";
    const name = nameKeys.map((key) => text(item[key])).find(Boolean) || id;
    return id ? { id, name } : null;
  }).filter((item): item is Option => Boolean(item));
}

export default function AdminMissionChallenges() {
  const { showError, showSuccess } = useApiFeedback();
  const [professions, setProfessions] = useState<Option[]>([]);
  const [missions, setMissions] = useState<Option[]>([]);
  const [rows, setRows] = useState<ChallengeRow[]>([]);
  const [professionId, setProfessionId] = useState("");
  const [problemNodeId, setProblemNodeId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("1440");
  const [extraXp, setExtraXp] = useState("100");
  const [instructions, setInstructions] = useState("");
  const [rewards, setRewards] = useState("");
  const [busy, setBusy] = useState(false);
  const [participants, setParticipants] = useState<Array<Record<string, unknown>>>([]);
  const [participantChallenge, setParticipantChallenge] = useState("");

  const load = async () => {
    const res = await api.publicChallenges.adminList();
    if (!res.ok) {
      showError(res.error || "Unable to load challenges.");
      return;
    }
    const list = Array.isArray(res.data) ? res.data : [];
    setRows(list.map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: text(item.publicMissionChallengeId ?? item.PublicMissionChallengeId),
        title: text(item.title ?? item.Title),
        status: text(item.status ?? item.Status),
        profession: text(item.professionName ?? item.ProfessionName),
        mission: text(item.missionTitle ?? item.MissionTitle),
        startsAtUtc: text(item.startsAtUtc ?? item.StartsAtUtc),
        extraXp: Number(item.extraXp ?? item.ExtraXp ?? 0) || 0,
      };
    }).filter((row) => row.id));
  };

  useEffect(() => {
    void load();
    api.professions.list().then((res) => {
      if (res.ok) setProfessions(optionsFrom(res.data, ["professionId", "ProfessionId", "id", "Id"], ["name", "Name"]));
    });
  }, []);

  useEffect(() => {
    const profession = professions.find((item) => item.id === professionId);
    if (!profession) {
      setMissions([]);
      return;
    }
    api.problemNodes.byProfession(profession.name).then((res) => {
      if (res.ok) setMissions(optionsFrom(res.data, ["problemNodeId", "ProblemNodeId", "id", "Id"], ["title", "Title", "name", "Name"]));
    });
  }, [professionId, professions]);

  const create = async (publish: boolean) => {
    setBusy(true);
    const created = await api.publicChallenges.create({
      professionId,
      problemNodeId,
      title,
      startsAtUtc: startsAt ? new Date(startsAt).toISOString() : null,
      durationMinutes: Number(durationMinutes),
      extraXp: Number(extraXp),
      instructions,
      additionalRewards: rewards,
      publish,
    });
    setBusy(false);
    if (!created.ok) {
      showError(created.error || "Challenge was not created.");
      return;
    }
    showSuccess({ title: publish ? "Challenge published" : "Draft saved" });
    await load();
  };

  return (
    <DashboardShell nav={ADMIN_NAV} title="Mission challenges" theme="admin">
      <div className="space-y-6 p-4">
        <section className="grid gap-3 rounded-2xl border border-white/10 bg-[#0d1119] p-4 md:grid-cols-2">
          <div>
            <Label>Profession</Label>
            <select className="mt-1 h-10 w-full rounded-md border border-white/10 bg-transparent px-3 text-sm" value={professionId} onChange={(event) => setProfessionId(event.target.value)}>
              <option value="">Select a profession</option>
              {professions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Mission</Label>
            <select className="mt-1 h-10 w-full rounded-md border border-white/10 bg-transparent px-3 text-sm" value={problemNodeId} onChange={(event) => setProblemNodeId(event.target.value)}>
              <option value="">Select a mission</option>
              {missions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Title</Label>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div>
            <Label>Start</Label>
            <Input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
          </div>
          <div>
            <Label>Duration (minutes)</Label>
            <Input value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} />
          </div>
          <div>
            <Label>Extra XP</Label>
            <Input value={extraXp} onChange={(event) => setExtraXp(event.target.value)} />
          </div>
          <div className="md:col-span-2">
            <Label>Instructions</Label>
            <Textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </div>
          <div className="md:col-span-2">
            <Label>Additional rewards</Label>
            <Textarea value={rewards} onChange={(event) => setRewards(event.target.value)} />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <Button type="button" disabled={busy} onClick={() => void create(false)}>Save draft</Button>
            <Button type="button" disabled={busy} onClick={() => void create(true)}>Publish</Button>
          </div>
        </section>
        <section className="space-y-3">
          {rows.map((row) => (
            <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4">
              <div>
                <p className="font-bold">{row.title}</p>
                <p className="text-xs text-white/60">{row.status} · {row.profession} · {row.mission} · extra XP {row.extraXp}</p>
              </div>
              <div className="flex gap-2">
                {row.status === "Draft" && <Button type="button" size="sm" onClick={() => void api.publicChallenges.publish(row.id).then(load)}>Publish</Button>}
                <Button type="button" size="sm" variant="outline" onClick={() => {
                  setParticipantChallenge(row.id);
                  void api.publicChallenges.participants(row.id).then((res) => {
                    setParticipants(res.ok && Array.isArray(res.data) ? res.data as Array<Record<string, unknown>> : []);
                  });
                }}>Participants</Button>
                {row.status !== "Cancelled" && row.status !== "Completed" && (
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    const reason = window.prompt("Cancellation reason") ?? "";
                    void api.publicChallenges.cancel(row.id, reason).then(load);
                  }}>Cancel</Button>
                )}
              </div>
            </article>
          ))}
          {rows.length === 0 && <p className="text-sm text-white/60">No challenges yet.</p>}
          {participantChallenge && (
            <div className="rounded-xl border border-white/10 p-4 text-sm">
              <p className="mb-2 font-bold">Participants</p>
              {participants.length === 0 && <p className="text-white/60">No participants yet.</p>}
              {participants.map((person, index) => (
                <p key={String(person.userId ?? person.UserId ?? index)} className="text-white/80">
                  {String(person.displayName ?? person.DisplayName ?? person.userId ?? person.UserId ?? "Participant")} · {String(person.participationStatus ?? person.ParticipationStatus ?? "")} · extra XP {String(person.extraChallengeXp ?? person.ExtraChallengeXp ?? 0)} · eligible {String(person.rewardsEligible ?? person.RewardsEligible ?? false)}
                </p>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
