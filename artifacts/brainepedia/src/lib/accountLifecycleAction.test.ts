import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it } from "node:test";
import { AccountLifecycleButton } from "../components/admin/AccountLifecycleButton";
import {
  accountLifecycleAction,
  attachAccountLifecycle,
  normalizeAccountDirectory,
  showAccountLifecycleAction,
} from "./accountLifecycleAction";

describe("account lifecycle action", () => {
  it("offers Deactivate for active and inactive users and Reactivate only after deactivation", () => {
    for (const status of ["Active", "active", "Inactive", "inactive", 0, 1, "0", "1", null, undefined, ""]) {
      assert.equal(accountLifecycleAction(status), "deactivate");
    }
    for (const status of ["Deactivated", "deactivated", 2, "2"]) {
      assert.equal(accountLifecycleAction(status), "reactivate");
    }
  });

  it("shows the control for a global admin and when the role flag is missing", () => {
    assert.equal(showAccountLifecycleAction("GlobalAdmin"), true);
    assert.equal(showAccountLifecycleAction(null), true);
    assert.equal(showAccountLifecycleAction(undefined), true);
    assert.equal(showAccountLifecycleAction("Employer"), false);
    assert.equal(showAccountLifecycleAction("User"), false);
  });

  it("keeps a deactivated user in the admin list and attaches the user id", () => {
    const rows = attachAccountLifecycle(
      [
        { profileId: "p1", email: "Jane@Example.com", userId: "", fullName: "Jane" },
        { profileId: "p2", email: "adedamola@example.com", userId: "", fullName: "Adedamola" },
      ],
      normalizeAccountDirectory([
        { id: "user-jane", email: "jane@example.com", role: "User", accountStatus: 2 },
        { id: "user-ade", userName: "adedamola@example.com", role: "User", accountStatus: "Active" },
      ]),
    );

    assert.equal(rows.length, 2);
    assert.equal(rows[0].userId, "user-jane");
    assert.equal(rows[0].accountStatus, 2);
    assert.equal(accountLifecycleAction(rows[0].accountStatus), "reactivate");
    assert.equal(rows[1].userId, "user-ade");
    assert.equal(accountLifecycleAction(rows[1].accountStatus), "deactivate");
  });

  it("renders a visible labeled control for a global admin row", () => {
    assert.equal(showAccountLifecycleAction("GlobalAdmin"), true);

    const active = renderToStaticMarkup(
      createElement(AccountLifecycleButton, { status: "Active", name: "Jane", onClick: () => {} }),
    );
    assert.match(active, />Deactivate</);
    assert.match(active, /data-action="deactivate"/);
    assert.match(active, /data-testid="account-lifecycle-action"/);
    assert.doesNotMatch(active, /<button[^>]*\sdisabled(?:[\s=>]|$)/);
    assert.doesNotMatch(active, /(?:^|[\s"'])hidden(?:[\s"']|$)|sr-only|display:\s*none|visibility:\s*hidden/);

    const deactivated = renderToStaticMarkup(
      createElement(AccountLifecycleButton, { status: 2, name: "Jane", onClick: () => {} }),
    );
    assert.match(deactivated, />Reactivate</);
    assert.match(deactivated, /data-action="reactivate"/);
    assert.doesNotMatch(deactivated, /<button[^>]*\sdisabled(?:[\s=>]|$)/);
  });
});
