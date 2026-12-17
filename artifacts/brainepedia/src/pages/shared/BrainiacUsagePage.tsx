import { Link, useLocation } from "wouter";
import { History } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { BrainiacCreditsCard } from "@/components/credits/BrainiacCreditsCard";
import { BrainiacUsageHistory } from "@/components/credits/BrainiacUsageHistory";
import { useBrainiacCredits } from "@/hooks/useBrainiacCredits";
import { USER_NAV } from "@/lib/userNav";
import { EMPLOYER_NAV } from "@/lib/employerNav";
import { ADMIN_NAV } from "@/lib/adminNav";
import { getUserRole } from "@/lib/auth";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function BrainiacUsagePage() {
  usePageTitle("Brainiac Credits");
  const role = getUserRole();
  const [, navigate] = useLocation();
  const credits = useBrainiacCredits();
  const isEmployer = role === "Employer";
  const isAdmin = role === "GlobalAdmin";
  const nav = isAdmin ? ADMIN_NAV : isEmployer ? EMPLOYER_NAV : USER_NAV;
  const theme = isAdmin ? "admin" : isEmployer ? "employer" : "user";
  const subscriptionHref = isEmployer ? "/employer/subscription" : isAdmin ? "/admin/subscriptions" : "/user/subscription";
  const billingHref = isEmployer ? "/employer/billing" : undefined;

  return (
    <DashboardShell nav={nav} title="Brainiac Credits & Usage" subtitle="// remaining.credits.usage.history" theme={theme}>
      <div className="space-y-6">
        {role === "User" && (
          <Link
            href="/user/virtual-self/history"
            className="flex items-center justify-between gap-4 rounded-2xl border border-[#e6e8ef] bg-white p-5 shadow-[0_8px_24px_rgba(28,33,54,0.04)] transition hover:border-[#d7c8ed] dark:border-white/10 dark:bg-[#0d1119]"
          >
            <span>
              <span className="flex items-center gap-2 text-base font-extrabold text-[#182137] dark:text-white">
                <History className="h-4 w-4 text-[#7d4ccc]" />
                Chat history
              </span>
              <span className="mt-1 block text-sm text-[#70798d] dark:text-white/60">
                Visitor conversations with your AI digital twin. Only you can see them.
              </span>
            </span>
            <span className="text-sm font-bold text-[#7d4ccc]">Open</span>
          </Link>
        )}
        <BrainiacCreditsCard
          balance={credits.balance}
          loading={credits.loading}
          error={credits.error}
          onRefresh={() => void credits.refresh()}
          onUpgrade={() => navigate(subscriptionHref)}
          onRecharge={() => void credits.startRecharge(isEmployer ? "Employer" : "User")}
          actionLoading={credits.rechargeLoading}
          usageHref={undefined}
          billingHref={billingHref}
        />
        {isEmployer && (
          <BrainiacCreditsCard
            title="Organization Brainiac credits"
            balance={credits.organizationBalance}
            loading={credits.organizationLoading}
            error={credits.organizationError}
            onRefresh={() => void credits.refreshOrganization()}
            onUpgrade={() => navigate("/employer/subscription")}
            onRecharge={() => navigate("/employer/billing")}
            billingHref="/employer/billing"
          />
        )}
        <BrainiacUsageHistory />
      </div>
    </DashboardShell>
  );
}
