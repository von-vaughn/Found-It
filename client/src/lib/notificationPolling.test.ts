import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVE_NOTIFICATION_POLL_MS,
  EMPTY_NOTIFICATION_POLL_MS,
  getNotificationPollInterval,
  hasNotificationSummaryChanged,
} from "./notificationPolling.ts";

describe("notificationPolling helpers", () => {
  it("backs off to 60s when user has zero notifications", () => {
    assert.equal(
      getNotificationPollInterval({
        unreadCount: 0,
        latestNotificationId: null,
      }),
      EMPTY_NOTIFICATION_POLL_MS,
    );
  });

  it("uses 30s active polling when summary is not yet loaded or has notifications", () => {
    assert.equal(getNotificationPollInterval(undefined), ACTIVE_NOTIFICATION_POLL_MS);
    assert.equal(
      getNotificationPollInterval({
        unreadCount: 2,
        latestNotificationId: "notif-2",
      }),
      ACTIVE_NOTIFICATION_POLL_MS,
    );
    assert.equal(
      getNotificationPollInterval({
        unreadCount: 0,
        latestNotificationId: "notif-1",
      }),
      ACTIVE_NOTIFICATION_POLL_MS,
    );
  });

  it("detects when summary changes without false positives on identical or initial polls", () => {
    assert.equal(
      hasNotificationSummaryChanged(undefined, {
        unreadCount: 0,
        latestNotificationId: null,
      }),
      false,
    );
    assert.equal(
      hasNotificationSummaryChanged(
        { unreadCount: 0, latestNotificationId: null },
        { unreadCount: 0, latestNotificationId: null },
      ),
      false,
    );
    assert.equal(
      hasNotificationSummaryChanged(
        { unreadCount: 0, latestNotificationId: null },
        { unreadCount: 1, latestNotificationId: "notif-1" },
      ),
      true,
    );
    assert.equal(
      hasNotificationSummaryChanged(
        { unreadCount: 1, latestNotificationId: "notif-1" },
        { unreadCount: 1, latestNotificationId: "notif-2" },
      ),
      true,
    );
  });
});
