import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { parseUtcInstant } from "@/lib/aiCredits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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

export function VirtualSelfHistory({ userId, compact = false }: { userId: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ThreadSummary | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!open || !userId) return;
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
  }, [open, page, userId]);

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

  return (
    <>
      <Button
        type="button"
        variant={compact ? "ghost" : "outline"}
        className={compact ? "h-8 px-2 text-xs text-white/80 hover:bg-white/10 hover:text-white" : "border-white/15 bg-transparent text-white hover:bg-white/5"}
        onClick={() => { setPage(1); setOpen(true); }}
      >
        <History className={compact ? "mr-1 h-3.5 w-3.5" : "mr-2 h-4 w-4"} />
        Chat history
      </Button>
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setSelected(null); setMessages([]); setPage(1); } }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-white/10 bg-[#0d1119] text-white sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Virtual self conversations</DialogTitle>
            <DialogDescription>Your visitors’ chats with your Virtual Self. Only you can open this history.</DialogDescription>
          </DialogHeader>
          {error && <p className="rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
          {loading && threads.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Loading threads…</div>
          ) : selected ? (
            <div className="space-y-3">
              <button type="button" className="text-xs text-[#00D2FF]" onClick={() => { setSelected(null); setMessages([]); }}>← All threads</button>
              <p className="text-sm font-semibold">{selected.visitorLabel}</p>
              <p className="text-xs text-white/50">{formatUtc(selected.startedAtUtc)} · {selected.messageCount} messages</p>
              {reading ? (
                <div className="flex items-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Opening thread…</div>
              ) : messages.length === 0 ? (
                <p className="text-sm text-white/60">This conversation has no messages.</p>
              ) : (
                <div className="space-y-2">
                  {messages.map((message) => (
                    <div key={message.messageId} className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${message.role === "user" ? "ml-auto bg-[#00D2FF] text-black" : "border border-white/10 bg-black/30 text-white/85"}`}>
                      <p className="text-[10px] font-bold uppercase tracking-wide">{message.speaker}</p>
                      <p className="whitespace-pre-wrap">{message.content}</p>
                      {message.createdAtUtc && <p className={`mt-1 text-[10px] ${message.role === "user" ? "text-black/60" : "text-white/40"}`}>{formatUtc(message.createdAtUtc)}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : threads.length === 0 ? (
            <p className="text-sm text-white/60">No visitor conversations yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {threads.map((thread) => (
                <button key={thread.conversationId} type="button" className="flex w-full flex-col items-start gap-1 py-3 text-left hover:bg-white/5" onClick={() => void openThread(thread)}>
                  <span className="text-sm font-semibold">{thread.visitorLabel}</span>
                  <span className="line-clamp-2 text-xs text-white/60">{thread.lastMessagePreview || "No preview"}</span>
                  <span className="text-[10px] text-white/40">{formatUtc(thread.lastMessageAtUtc || thread.startedAtUtc)} · {thread.messageCount} messages</span>
                </button>
              ))}
              {page < totalPages && (
                <div className="py-3">
                  <Button type="button" variant="outline" className="w-full border-white/15 bg-transparent text-white" disabled={loading} onClick={() => setPage((current) => current + 1)}>
                    {loading ? "Loading…" : "Load more"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
