import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { ADMIN_NAV } from "@/lib/adminNav";
import { api } from "@/lib/api";
import { formatRecordedUtc } from "@/lib/aiCredits";

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

export default function AdminUserMissions() {
  const params = useParams<{ userId: string }>();
  const userId = params.userId || "";
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!userId) return;
    api.accountAdmin.missionActivity(userId).then((res) => {
      if (!res.ok) {
        setError(res.error || "Unable to load mission activity.");
        return;
      }
      const root = (res.data ?? {}) as { items?: unknown; Items?: unknown };
      const list = Array.isArray(res.data) ? res.data : root.items ?? root.Items ?? [];
      setRows(Array.isArray(list) ? list as Array<Record<string, unknown>> : []);
    });
  }, [userId]);

  const openDetail = async (sessionId: string) => {
    const res = await api.accountAdmin.missionActivityDetail(userId, sessionId);
    if (!res.ok) {
      setError(res.error || "Unable to load that mission.");
      return;
    }
    setDetail((res.data ?? {}) as Record<string, unknown>);
  };

  return (
    <DashboardShell nav={ADMIN_NAV} title="User mission activity" theme="admin">
      <div className="space-y-4 p-4">
        {error && <p className="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
        <div className="space-y-2">
          {rows.map((row) => {
            const sessionId = text(row.experienceSessionId ?? row.ExperienceSessionId);
            return (
              <button key={sessionId} type="button" className="w-full rounded-xl border border-white/10 p-3 text-left hover:bg-white/5" onClick={() => void openDetail(sessionId)}>
                <p className="font-bold">{text(row.missionTitle ?? row.MissionTitle) || "Mission"}</p>
                <p className="text-xs text-white/60">{text(row.profession ?? row.Profession)} · {text(row.status ?? row.Status)} · {text(row.stage ?? row.Stage)}</p>
              </button>
            );
          })}
          {rows.length === 0 && !error && <p className="text-sm text-white/60">No mission activity for this user.</p>}
        </div>
        {detail && (
          <pre className="overflow-auto rounded-xl border border-white/10 bg-black/30 p-4 text-xs leading-5 text-white/80">
            {JSON.stringify(detail, (key, value) => key.toLowerCase().includes("reasoning") ? undefined : value, 2)}
          </pre>
        )}
        {detail && <p className="text-xs text-white/50">Timestamps are shown as recorded. Started {formatRecordedUtc(text(detail.startedAtUtc ?? detail.StartedAtUtc))}.</p>}
      </div>
    </DashboardShell>
  );
}
