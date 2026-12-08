import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Request, Response } from "express";
import { pool } from "../config/db";
import { migrate } from "../db/migrate";
import { createUser } from "../repositories/user.repository";
import { hashPassword } from "../utils/password";
import {
  deleteMyNotification,
  getMyNotifications,
  getMyUnreadNotificationCount,
  markMyNotificationRead,
} from "./notifications.controller";

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as Record<string, unknown> | null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: Record<string, unknown>) {
      this.body = data;
      return this;
    },
  };
  return res;
}

describe("Notification Summary & Pagination Controller", () => {
  const TEST_EMAIL = "notif-summary-test@wmsu.edu.ph";
  let userId = "";

  before(async () => {
    await migrate();
    await pool.query('DELETE FROM "user" WHERE email = $1', [TEST_EMAIL]);
    const passwordHash = await hashPassword("ValidPassword123!");
    const user = await createUser({
      firstName: "Notif",
      lastName: "Tester",
      email: TEST_EMAIL,
      schoolId: "2026-99991",
      passwordHash,
      role: "school_user",
      isVerified: true,
    });
    userId = user.id;
  });

  after(async () => {
    if (userId) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [userId]);
    }
  });

  it("returns empty summary and empty page when user has no notifications", async () => {
    const summaryRes = createMockRes();
    await getMyUnreadNotificationCount(
      { user: { sub: userId, role: "school_user" } } as unknown as Request,
      summaryRes as unknown as Response,
    );
    assert.equal(summaryRes.statusCode, 200);
    assert.deepEqual(summaryRes.body, {
      unreadCount: 0,
      latestNotificationId: null,
    });

    const listRes = createMockRes();
    await getMyNotifications(
      {
        user: { sub: userId, role: "school_user" },
        query: { limit: "100", offset: "0" },
      } as unknown as Request,
      listRes as unknown as Response,
    );
    assert.equal(listRes.statusCode, 200);
    assert.deepEqual(listRes.body, {
      notifications: [],
      count: 0,
      unreadCount: 0,
      hasMore: false,
    });
  });

  it("detects newly inserted notifications, read transitions, and deletions accurately", async () => {
    const insertRes = await pool.query<{ id: string }>(
      `INSERT INTO notification (user_id, kind, event, title, message)
       VALUES ($1, 'claim', 'approved', 'Claim approved', 'Your claim was approved.')
       RETURNING id`,
      [userId],
    );
    const notifId = insertRes.rows[0].id;

    // Summary reflects new unread notification immediately
    const summaryAfterInsert = createMockRes();
    await getMyUnreadNotificationCount(
      { user: { sub: userId, role: "school_user" } } as unknown as Request,
      summaryAfterInsert as unknown as Response,
    );
    assert.deepEqual(summaryAfterInsert.body, {
      unreadCount: 1,
      latestNotificationId: notifId,
    });

    // Mark as read -> unreadCount becomes 0 while latestNotificationId stays set
    const readRes = createMockRes();
    await markMyNotificationRead(
      {
        user: { sub: userId, role: "school_user" },
        params: { id: notifId },
      } as unknown as Request,
      readRes as unknown as Response,
    );
    assert.equal(readRes.statusCode, 200);

    const summaryAfterRead = createMockRes();
    await getMyUnreadNotificationCount(
      { user: { sub: userId, role: "school_user" } } as unknown as Request,
      summaryAfterRead as unknown as Response,
    );
    assert.deepEqual(summaryAfterRead.body, {
      unreadCount: 0,
      latestNotificationId: notifId,
    });

    // Delete notification -> back to empty summary
    const deleteRes = createMockRes();
    await deleteMyNotification(
      {
        user: { sub: userId, role: "school_user" },
        params: { id: notifId },
      } as unknown as Request,
      deleteRes as unknown as Response,
    );
    assert.equal(deleteRes.statusCode, 200);

    const summaryAfterDelete = createMockRes();
    await getMyUnreadNotificationCount(
      { user: { sub: userId, role: "school_user" } } as unknown as Request,
      summaryAfterDelete as unknown as Response,
    );
    assert.deepEqual(summaryAfterDelete.body, {
      unreadCount: 0,
      latestNotificationId: null,
    });
  });
});
