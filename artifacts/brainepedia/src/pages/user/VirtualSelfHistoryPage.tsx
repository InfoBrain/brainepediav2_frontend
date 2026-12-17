import { Link } from "wouter";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { VirtualSelfHistory } from "@/components/virtual-self/VirtualSelfHistory";
import { usePageTitle } from "@/hooks/usePageTitle";
import { getUserId } from "@/lib/auth";
import { USER_NAV } from "@/lib/userNav";

export default function VirtualSelfHistoryPage() {
  usePageTitle("Chat history");
  const userId = getUserId();

  return (
    <DashboardShell
      nav={USER_NAV}
      title="Chat history"
      subtitle="Visitor conversations with your AI digital twin"
      theme="user"
    >
      <div className="space-y-4">
        <p className="max-w-2xl text-sm text-[#70798d] dark:text-white/60">
          These are conversations visitors had with your digital twin. They stay on your dashboard and are not shown on your public profile.
        </p>
        {userId ? (
          <VirtualSelfHistory userId={userId} />
        ) : (
          <section className="rounded-2xl border border-[#e6e8ef] bg-white p-5 text-sm text-[#70798d] dark:border-white/10 dark:bg-[#0d1119] dark:text-white/60">
            Sign in to view conversations with your digital twin.{" "}
            <Link href="/auth/login" className="font-bold text-[#7d4ccc]">Log in</Link>
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
