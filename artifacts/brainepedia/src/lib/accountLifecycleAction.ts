export type AccountLifecycleAction = "deactivate" | "reactivate";

export type AccountDirectoryUser = {
  id: string;
  email: string;
  role: string;
  accountStatus: unknown;
};

type ProfileAccountRow = {
  email: string;
  userId: string;
  accountStatus?: unknown;
  role?: string;
};

/** Deactivated is the only status that should offer restore. Inactive users can still be deactivated. */
export function isDeactivatedStatus(status: unknown): boolean {
  if (status === 2 || status === "2") return true;
  return String(status ?? "").trim().toLowerCase() === "deactivated";
}

export function accountLifecycleAction(status: unknown): AccountLifecycleAction {
  return isDeactivatedStatus(status) ? "reactivate" : "deactivate";
}

export function accountLifecycleLabel(status: unknown): "Deactivate" | "Reactivate" {
  return accountLifecycleAction(status) === "deactivate" ? "Deactivate" : "Reactivate";
}

/**
 * The admin users page is already limited to Global Admin.
 * A missing or unrecognized role must not hide the control.
 * Hide it only when the viewer is positively an employer or a regular user.
 */
export function showAccountLifecycleAction(role: string | null | undefined): boolean {
  return role !== "Employer" && role !== "User";
}

export function normalizeAccountDirectory(data: unknown): AccountDirectoryUser[] {
  const record = data as { users?: unknown; items?: unknown; data?: unknown } | null;
  const arr = Array.isArray(data)
    ? data
    : Array.isArray(record?.users)
      ? record.users
      : Array.isArray(record?.items)
        ? record.items
        : Array.isArray(record?.data)
          ? record.data
          : [];

  return arr.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = String(row.id ?? row.Id ?? row.userId ?? row.UserId ?? "").trim();
    if (!id) return [];
    const email = directoryEmail(row);
    const role = String(row.role ?? row.Role ?? "");
    const accountStatus = row.accountStatus ?? row.AccountStatus;
    return [{ id, email, role, accountStatus }];
  });
}

/** Keep every profile row, including deactivated accounts, and attach the id the lifecycle API needs. */
export function attachAccountLifecycle<T extends ProfileAccountRow>(
  profiles: T[],
  users: AccountDirectoryUser[],
): Array<T & { userId: string; accountStatus: unknown; role: string }> {
  const byId = new Map<string, AccountDirectoryUser>();
  const byEmail = new Map<string, AccountDirectoryUser>();
  for (const user of users) {
    if (user.id) byId.set(user.id, user);
    const email = user.email.trim().toLowerCase();
    if (email) byEmail.set(email, user);
  }

  return profiles.map((profile) => {
    const match =
      (profile.userId && byId.get(profile.userId)) ||
      byEmail.get(profile.email.trim().toLowerCase());
    return {
      ...profile,
      userId: profile.userId || match?.id || "",
      accountStatus: match && match.accountStatus != null ? match.accountStatus : profile.accountStatus ?? "Active",
      role: match?.role || profile.role || "",
    };
  });
}

function directoryEmail(row: Record<string, unknown>): string {
  const email = String(row.email ?? row.Email ?? row.emailAddress ?? "").trim();
  if (email) return email;
  const userName = String(row.userName ?? row.UserName ?? "").trim();
  return userName.includes("@") ? userName : "";
}
