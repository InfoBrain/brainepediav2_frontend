import React from "react";
import { Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountLifecycleAction, accountLifecycleLabel, isDeactivatedStatus } from "@/lib/accountLifecycleAction";

export function AccountLifecycleButton({
  status,
  name,
  onClick,
}: {
  status: unknown;
  name: string;
  onClick: () => void;
}) {
  const action = accountLifecycleAction(status);
  const deactivated = isDeactivatedStatus(status);
  const label = accountLifecycleLabel(status);
  const Icon = deactivated ? RotateCcw : Ban;

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      data-testid="account-lifecycle-action"
      data-action={action}
      aria-label={`${label} ${name}`}
      title={`${label} this account`}
      onClick={onClick}
      className={
        deactivated
          ? "h-8 shrink-0 border-emerald-400/60 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200"
          : "h-8 shrink-0 border-red-400/60 bg-red-500/15 px-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/25 hover:text-red-200"
      }
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );
}
