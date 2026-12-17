import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { getUserId } from "@/lib/auth";
import { parseUtcInstant } from "@/lib/aiCredits";
import { Button } from "@/components/ui/button";

type ThreadSummary = {
  conversationId: string;
  visitorLabel: string;
  startedAtUtc: string | null;
  lastMessageAtUtc: string | null;
  messageCount: number;
  lastMessagePreview: string;
};

type ThreadMessage = {
  messageId: string;
  role: "user" | "assistant";
  speaker: "Visitor" | "Virtual Self";
  content: string;
  createdAtUtc: string | null;
};

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function formatUtc(value: string | null): string {
  if (!value) return "";
  const date = parseUtcInstant(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function normalizeSummary(raw: unknown): ThreadSummary | null {
  const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const conversationId = text(item.conversationId ?? item.ConversationId);
  if (!conversationId) return null;
  return {
    conversationId,
    visitorLabel: text(item.visitorLabel ?? item.VisitorLabel) || "Visitor",
    startedAtUtc: text(item.startedAtUtc ?? item.StartedAtUtc) || null,
    lastMessageAtUtc: text(item.lastMessageAtUtc ?? item.LastMessageAtUtc) || null,
    messageCount: Number(item.messageCount ?? item.MessageCount ?? 0) || 0,
    lastMessagePreview: text(item.lastMessagePreview ?? item.LastMessagePreview),
  };
}

function speakerFrom(raw: Record<string, unknown>): ThreadMessage["speaker"] {
  const sender = text(raw.sender ?? raw.Sender ?? raw.role ?? raw.Role).toLowerCase();
  return sender === "assistant" || sender.includes("virtual") ? "Virtual Self" : "Visitor";
}

export function VirtualSelfHistory({ userId }: { userId: string }) {
  const signedInUserId = getUserId();
  const allowed = Boolean(userId) && signedInUserId === userId;
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ThreadSummary | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      const res = await api.profiles.listVirtualSelfHistory(userId, { pageNumber: page, pageSize: 20 });
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.status === 403 ? "Only the profile owner can read this history." : (res.error || "Unable to load chat history."));
        if (page === 1) setThreads([]);
        return;
      }
      const root = (res.data ?? {}) as Record<string, unknown>;
      const list = root.conversations ?? root.Conversations ?? [];
      const next = Array.isArray(list) ? list.map(normalizeSummary).filter((item): item is ThreadSummary => Boolean(item)) : [];
      setTotalPages(Number(root.totalPages ?? root.TotalPages ?? 1) || 1);
      setThreads((current) => page === 1
        ? next
        : [...current, ...next.filter((item) => !current.some((existing) => existing.conversationId === item.conversationId))]);
    })();
    return () => { cancelled = true; };
  }, [allowed, page, userId]);

  const openThread = async (thread: ThreadSummary) => {
    setSelected(thread);
    setReading(true);
    setMessages([]);
    const res = await api.profiles.getVirtualSelfThread(userId, thread.conversationId);
    setReading(false);
    if (!res.ok) {
      setError(res.error || "Unable to open that conversation.");
      return;
    }
    const root = (res.data ?? {}) as Record<string, unknown>;
    const list = root.messages ?? root.Messages ?? [];
    setMessages(Array.isArray(list) ? list.map((raw) => {
      const item = raw as Record<string, unknown>;
      const speaker = speakerFrom(item);
      return {
        messageId: text(item.messageId ?? item.MessageId) || `${speaker}-${text(item.createdAtUtc ?? item.CreatedAtUtc)}`,
        role: speaker === "Virtual Self" ? "assistant" : "user",
        speaker,
        content: text(item.content ?? item.Content),
        createdAtUtc: text(item.createdAtUtc ?? item.CreatedAtUtc) || null,
      } satisfies ThreadMessage;
    }) : []);
  };

  if (!allowed) {
    return (
      <section className="rounded-2xl border border-[#e6e8ef] bg-white p-5 text-sm text-[#70798d] dark:border-white/10 dark:bg-[#0d1119] dark:text-white/60">
        Only the owner of this digital twin can view chat history.
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[#e6e8ef] bg-white p-5 text-[#182137] shadow-[0_8px_24px_rgba(28,33,54,0.04)] dark:border-white/10 dark:bg-[#0d1119] dark:text-white">
      <h2 className="text-lg font-extrabold">Virtual self conversations</h2>
      <p className="mt-1 text-sm text-[#70798d] dark:text-white/60">Your visitors’ chats with your Virtual Self. Only you can open this history.</p>
      {error && <p className="mt-4 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-700 dark:text-red-200">{error}</p>}
      {loading && threads.length === 0 ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-[#70798d] dark:text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Loading threads…</div>
      ) : selected ? (
        <div className="mt-4 space-y-3">
          <button type="button" className="text-xs font-bold text-[#7d4ccc]" onClick={() => { setSelected(null); setMessages([]); }}>← All threads</button>
          <p className="text-sm font-semibold">{selected.visitorLabel}</p>
          <p className="text-xs text-[#70798d] dark:text-white/50">{formatUtc(selected.startedAtUtc)} · {selected.messageCount} messages</p>
          {reading ? (
            <div className="flex items-center gap-2 text-sm text-[#70798d] dark:text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Opening thread…</div>
          ) : messages.length === 0 ? (
            <p className="text-sm text-[#70798d] dark:text-white/60">This conversation has no messages.</p>
          ) : (
            <div className="space-y-2">
              {messages.map((message) => (
                <div key={message.messageId} className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${message.role === "user" ? "ml-auto bg-[#7d4ccc] text-white" : "border border-[#e6e8ef] bg-[#f7f8fb] text-[#182137] dark:border-white/10 dark:bg-black/30 dark:text-white/85"}`}>
                  <p className="text-[10px] font-bold uppercase tracking-wide">{message.speaker}</p>
                  <p className="whitespace-pre-wrap">{message.content}</p>
                  {message.createdAtUtc && <p className={`mt-1 text-[10px] ${message.role === "user" ? "text-white/70" : "text-[#70798d] dark:text-white/40"}`}>{formatUtc(message.createdAtUtc)}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : threads.length === 0 ? (
        <p className="mt-4 text-sm text-[#70798d] dark:text-white/60">No visitor conversations yet.</p>
      ) : (
        <div className="mt-2 divide-y divide-[#e6e8ef] dark:divide-white/10">
          {threads.map((thread) => (
            <button key={thread.conversationId} type="button" className="flex w-full flex-col items-start gap-1 py-3 text-left hover:bg-[#f7f8fb] dark:hover:bg-white/5" onClick={() => void openThread(thread)}>
              <span className="text-sm font-semibold">{thread.visitorLabel}</span>
              <span className="line-clamp-2 text-xs text-[#70798d] dark:text-white/60">{thread.lastMessagePreview || "No preview"}</span>
              <span className="text-[10px] text-[#8c93a2] dark:text-white/40">{formatUtc(thread.lastMessageAtUtc || thread.startedAtUtc)} · {thread.messageCount} messages</span>
            </button>
          ))}
          {page < totalPages && (
            <div className="py-3">
              <Button type="button" variant="outline" className="w-full" disabled={loading} onClick={() => setPage((current) => current + 1)}>
                {loading ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
