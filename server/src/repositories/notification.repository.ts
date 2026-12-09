import type { PoolClient } from "pg";
import { pool } from "../config/db";

export type NotificationKind = "claim" | "return" | "item" | "flag" | "account";
export type NotificationAudience = "user" | "admin";
export type NotificationEvent =
  | "submitted"
  | "approved"
  | "rejected"
  | "claimed"
  | "returned"
  | "deleted"
  | "flagged"
  | "published"
  | "received"
  | "updated"
  | "expiring";

export interface Notification {
  id: string;
  itemId: string | null;
  requestId: string | null;
  kind: NotificationKind;
  event: NotificationEvent;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationRow {
  id: string;
  item_id: string | null;
  request_id: string | null;
  kind: NotificationKind;
  event: NotificationEvent;
  title: string;
  message: string;
  is_read: boolean;
  created_at: Date | string;
}

function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    itemId: row.item_id,
    requestId: row.request_id,
    kind: row.kind,
    event: row.event,
    title: row.title,
    message: row.message,
    isRead: row.is_read,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function createAdminSubmissionNotifications(
  client: PoolClient,
  requestId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, audience, title, message
     )
     SELECT admin.id, rq.item_id, rq.id, rq.kind, 'submitted', 'admin',
            CASE rq.kind
              WHEN 'claim' THEN 'New claim request'
              ELSE 'New return request'
            END,
            submitter.first_name || ' ' || submitter.last_name ||
              CASE rq.kind
                WHEN 'claim' THEN ' submitted a claim for '
                ELSE ' submitted a return report for '
              END || item.name || '.'
     FROM request rq
     JOIN item ON item.id = rq.item_id
     JOIN report ON report.id = item.report_id
     JOIN "user" submitter ON submitter.id = rq.user_id
     CROSS JOIN "user" admin
     WHERE rq.id = $1
       AND admin.role IN ('staff', 'admin')
       AND admin.is_active = TRUE
       AND admin.is_verified = TRUE
       AND (admin.suspended_until IS NULL OR admin.suspended_until <= NOW())
       AND admin.id <> rq.user_id
       AND NOT (report.posted_as_staff = FALSE AND admin.id = report.user_id)`,
    [requestId],
  );
}

/**
 * Alerts the school_user finder when someone submits a claim on their Found
 * post while the physical item has not yet been received by OSA.
 * Deduplicated per item so multiple/resubmitted claims do not spam the finder.
 * Returns true if a notification was inserted.
 */
export async function createFinderClaimSubmissionNotification(
  client: PoolClient,
  requestId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     )
     SELECT reporter.id, rq.item_id, rq.id, 'claim', 'submitted',
            'Someone claimed your found item',
            'A claim was submitted for "' || item.name ||
              '". Please surrender the physical item to the OSA office for verification.'
     FROM request rq
     JOIN item ON item.id = rq.item_id
     JOIN report ON report.id = item.report_id
     JOIN "user" reporter ON reporter.id = report.user_id
     WHERE rq.id = $1
       AND rq.kind = 'claim'
       AND item.received_by_osa = FALSE
       AND report.posted_as_staff = FALSE
       AND reporter.id <> rq.user_id
       AND reporter.role = 'school_user'
       AND reporter.is_active = TRUE
       AND reporter.is_verified = TRUE
       AND (reporter.suspended_until IS NULL OR reporter.suspended_until <= NOW())
       AND NOT EXISTS (
         SELECT 1 FROM notification existing
         WHERE existing.user_id = reporter.id
           AND existing.item_id = rq.item_id
           AND existing.kind = 'claim'
           AND existing.event = 'submitted'
           AND existing.title = 'Someone claimed your found item'
       )`,
    [requestId],
  );
  return (rowCount ?? 0) > 0;
}

export async function createFinderSurrenderReminderNotification(
  client: PoolClient,
  input: {
    itemId: string;
    itemName: string;
    finderId: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, NULL, 'claim', 'submitted', $3, $4)`,
    [
      input.finderId,
      input.itemId,
      "Reminder: surrender found item to OSA",
      `OSA reminder: someone claimed "${input.itemName}". Please surrender the physical item to the OSA office for verification.`,
    ],
  );
}

export async function createReturnFinderSurrenderReminderNotification(
  client: PoolClient,
  input: {
    itemId: string;
    requestId: string;
    itemName: string;
    finderId: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, $3, 'return', 'submitted', $4, $5)`,
    [
      input.finderId,
      input.itemId,
      input.requestId,
      "Reminder: surrender found item to OSA",
      `OSA reminder: please surrender "${input.itemName}" to the OSA office so your return request can be verified and approved.`,
    ],
  );
}

export async function createPublishedRejectedReturnNotification(
  client: PoolClient,
  input: {
    finderId: string;
    publishedItemId: string;
    requestId: string;
    itemName: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, $3, 'item', 'published', $4, $5)`,
    [
      input.finderId,
      input.publishedItemId,
      input.requestId,
      "Found item posted publicly",
      `OSA posted your surrendered item "${input.itemName}" as a public found listing so its rightful owner can claim it.`,
    ],
  );
}

export async function createRequestStatusNotification(
  client: PoolClient,
  input: {
    requestId: string;
    itemId: string;
    ownerItemId?: string;
    itemName: string;
    kind: NotificationKind;
    status: NotificationEvent;
    requesterId: string | null;
    itemOwnerId: string;
    itemPostedAsStaff?: boolean;
    actorUserId?: string;
    reason?: string;
    instructions?: string;
    notifyOwnerOnReturnRejected?: boolean;
  },
): Promise<void> {
  if (!["approved", "rejected", "returned"].includes(input.status)) {
    return;
  }

  // 1. Notify the requester (finder for returns, claimant for claims)
  const requesterTitle =
    input.status === "approved"
      ? input.kind === "return"
        ? "Return request approved"
        : "Claim approved"
      : input.status === "rejected"
        ? input.kind === "return"
          ? "Return request rejected"
          : "Claim rejected"
        : "Item returned";

  const requesterMessage =
    input.status === "approved"
      ? input.kind === "return"
        ? `Your return request for ${input.itemName} was approved.`
        : input.instructions
          ? `Your claim for ${input.itemName} was approved. Instructions: ${input.instructions}`
          : `Your claim for ${input.itemName} was approved.`
      : input.status === "rejected"
        ? input.kind === "return"
          ? input.reason
            ? `Your return request for ${input.itemName} was rejected: ${input.reason}`
            : `Your return request for ${input.itemName} was rejected.`
          : input.reason
            ? `Your claim for ${input.itemName} was rejected: ${input.reason}`
            : `Your claim for ${input.itemName} was rejected.`
        : input.kind === "claim"
          ? `${input.itemName} has been returned to its owner.`
          : `Your return of ${input.itemName} to the OSA office has been recorded.`;

  if (input.requesterId && input.requesterId !== input.actorUserId) {
    await client.query(
      `INSERT INTO notification (
         user_id, item_id, request_id, kind, event, title, message
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.requesterId,
        input.itemId,
        input.requestId,
        input.kind,
        input.status,
        requesterTitle,
        requesterMessage,
      ],
    );
  }

  // 2. When a return request is approved or completed, notify the person who lost the item
  // Skip when the lost item was posted at the OSA desk on behalf of a walk-in guest
  // (posted_as_staff = TRUE) or when the owner is the acting staff member.
  if (
    input.kind === "return" &&
    !input.itemPostedAsStaff &&
    input.itemOwnerId &&
    input.itemOwnerId !== input.requesterId &&
    input.itemOwnerId !== input.actorUserId
  ) {
    if (input.status === "approved") {
      const ownerMessage = input.instructions
        ? `Someone returned your lost item "${input.itemName}". ${input.instructions}`
        : `Someone returned your lost item "${input.itemName}". Please visit the OSA office to verify and claim it.`;
      await client.query(
        `INSERT INTO notification (
           user_id, item_id, request_id, kind, event, title, message
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.itemOwnerId,
          input.itemId,
          input.requestId,
          "return",
          "approved",
          "Someone returned your lost item",
          ownerMessage,
        ],
      );
    } else if (input.status === "returned") {
      await client.query(
        `INSERT INTO notification (
           user_id, item_id, request_id, kind, event, title, message
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.itemOwnerId,
          input.ownerItemId ?? input.itemId,
          input.requestId,
          "return",
          "returned",
          "Lost item returned",
          `Your lost item "${input.itemName}" has been marked as returned to you.`,
        ],
      );
    } else if (
      input.status === "rejected" &&
      input.notifyOwnerOnReturnRejected
    ) {
      await client.query(
        `INSERT INTO notification (
           user_id, item_id, request_id, kind, event, title, message
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.itemOwnerId,
          input.ownerItemId ?? input.itemId,
          input.requestId,
          "return",
          "rejected",
          "Approved return cancelled",
          `The previously approved return for your lost item "${input.itemName}" was rejected. Please disregard the earlier pickup notice.`,
        ],
      );
    }
  }
}

export async function createClaimedNotifications(
  client: PoolClient,
  input: {
    requestId: string;
    itemId: string;
    itemName: string;
    requesterId: string | null;
    itemOwnerId: string;
    itemPostedAsStaff?: boolean;
    actorUserId?: string;
    status?: "claimed" | "returned";
  },
): Promise<void> {
  const shouldNotifyOwner =
    !input.itemPostedAsStaff &&
    Boolean(input.itemOwnerId) &&
    input.itemOwnerId !== input.requesterId &&
    input.itemOwnerId !== input.actorUserId;

  const shouldNotifyClaimant =
    Boolean(input.requesterId) && input.requesterId !== input.actorUserId;

  if (shouldNotifyClaimant && input.requesterId) {
    const claimantEvent: NotificationEvent =
      input.status === "returned" ? "returned" : "claimed";
    const claimantTitle =
      input.status === "returned" ? "Item returned" : "Item claimed";
    const claimantMessage =
      input.status === "returned"
        ? `${input.itemName} has been returned to you.`
        : `You have successfully claimed "${input.itemName}".`;

    await client.query(
      `INSERT INTO notification (
         user_id, item_id, request_id, kind, event, title, message
       ) VALUES ($1, $2, $3, 'claim', $4, $5, $6)`,
      [
        input.requesterId,
        input.itemId,
        input.requestId,
        claimantEvent,
        claimantTitle,
        claimantMessage,
      ],
    );
  }

  if (shouldNotifyOwner) {
    await client.query(
      `INSERT INTO notification (
         user_id, item_id, request_id, kind, event, title, message
       ) VALUES ($1, $2, $3, 'claim', 'returned', 'Item returned', $4)`,
      [
        input.itemOwnerId,
        input.itemId,
        input.requestId,
        `${input.itemName} has been successfully returned to its rightful owner.`,
      ],
    );
  }
}

export interface NotificationSummary {
  unreadCount: number;
  latestNotificationId: string | null;
}

export async function getNotificationSummaryForUser(
  userId: string,
  audience?: NotificationAudience,
): Promise<NotificationSummary> {
  const audienceClause = audience ? "AND audience = $2" : "";
  const params = audience ? [userId, audience] : [userId];
  const { rows } = await pool.query<{
    unread_count: number;
    latest_id: string | null;
  }>(
    `SELECT
       (SELECT COUNT(*)::int
        FROM notification
        WHERE user_id = $1 AND is_read = FALSE ${audienceClause}) AS unread_count,
       (SELECT id
        FROM notification
        WHERE user_id = $1 ${audienceClause}
        ORDER BY created_at DESC, id DESC
        LIMIT 1) AS latest_id`,
    params,
  );
  return {
    unreadCount: rows[0]?.unread_count ?? 0,
    latestNotificationId: rows[0]?.latest_id ?? null,
  };
}

export async function listNotificationsPageForUser(
  userId: string,
  pagination: { limit: number; offset: number } = { limit: 100, offset: 0 },
  audience?: NotificationAudience,
): Promise<{ notifications: Notification[]; hasMore: boolean; unreadCount: number }> {
  const listParams: unknown[] = [userId, pagination.limit + 1, pagination.offset];
  const unreadParams: unknown[] = [userId];
  let listAudienceClause = "";
  let unreadAudienceClause = "";
  if (audience) {
    listParams.push(audience);
    listAudienceClause = "AND audience = $4";
    unreadParams.push(audience);
    unreadAudienceClause = "AND audience = $2";
  }
  const [listResult, unreadResult] = await Promise.all([
    pool.query<NotificationRow>(
      `SELECT id, item_id, request_id, kind, event, title, message,
              is_read, created_at
       FROM notification
       WHERE user_id = $1 ${listAudienceClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      listParams,
    ),
    pool.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM notification
       WHERE user_id = $1 AND is_read = FALSE ${unreadAudienceClause}`,
      unreadParams,
    ),
  ]);

  const hasMore = listResult.rows.length > pagination.limit;
  const pageRows = hasMore
    ? listResult.rows.slice(0, pagination.limit)
    : listResult.rows;
  return {
    notifications: pageRows.map(toNotification),
    hasMore,
    unreadCount: unreadResult.rows[0]?.count ?? 0,
  };
}

export async function listNotificationsForUser(
  userId: string,
  audience?: NotificationAudience,
): Promise<Notification[]> {
  const { notifications } = await listNotificationsPageForUser(
    userId,
    { limit: 100, offset: 0 },
    audience,
  );
  return notifications;
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE notification
     SET is_read = TRUE
     WHERE id = $1 AND user_id = $2`,
    [notificationId, userId],
  );
  return rowCount === 1;
}

export async function markAllNotificationsRead(
  userId: string,
  audience?: NotificationAudience,
): Promise<void> {
  if (audience) {
    await pool.query(
      `UPDATE notification
       SET is_read = TRUE
       WHERE user_id = $1 AND audience = $2 AND is_read = FALSE`,
      [userId, audience],
    );
    return;
  }
  await pool.query(
    `UPDATE notification
     SET is_read = TRUE
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId],
  );
}

export async function deleteNotificationForUser(
  userId: string,
  notificationId: string,
): Promise<boolean> {
  const { rowCount } = await pool.query(
    "DELETE FROM notification WHERE id = $1 AND user_id = $2",
    [notificationId, userId],
  );
  return rowCount === 1;
}

export async function deleteReadNotificationsForUser(
  userId: string,
  audience?: NotificationAudience,
): Promise<void> {
  if (audience) {
    await pool.query(
      "DELETE FROM notification WHERE user_id = $1 AND audience = $2 AND is_read = TRUE",
      [userId, audience],
    );
    return;
  }
  await pool.query(
    "DELETE FROM notification WHERE user_id = $1 AND is_read = TRUE",
    [userId],
  );
}

export async function createAdminItemFlagNotifications(input: {
  itemId: string;
  itemName: string;
  reporterId: string;
  reason: string;
}): Promise<void> {
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, audience, title, message
     )
     SELECT admin.id, $1, NULL, 'flag', 'flagged', 'admin',
            'Item report flagged for review',
            flagger.first_name || ' ' || flagger.last_name ||
              ' flagged "' || $2 || '": ' || $4
     FROM "user" flagger
     CROSS JOIN "user" admin
     WHERE flagger.id = $3
       AND admin.role IN ('staff', 'admin')
       AND admin.is_active = TRUE
       AND admin.is_verified = TRUE
       AND (admin.suspended_until IS NULL OR admin.suspended_until <= NOW())
       AND admin.id <> flagger.id`,
    [input.itemId, input.itemName, input.reporterId, input.reason],
  );
}

export async function createItemDeletedNotification(input: {
  userId: string;
  itemName: string;
  reason: string;
  actorRole?: "staff" | "admin";
}): Promise<void> {
  const actorLabel =
    input.actorRole === "staff" ? "OSA staff" : "an administrator";
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     )
     VALUES ($1, NULL, NULL, 'item', 'deleted', $2, $3)`,
    [
      input.userId,
      "Your item report was removed",
      `Your report "${input.itemName}" was removed by ${actorLabel}. Reason: ${input.reason}`,
    ],
  );
}

export async function createOsaReceiptConfirmedNotification(
  client: PoolClient,
  input: {
    finderId: string;
    itemId: string;
    requestId?: string | null;
    itemName: string;
    kind: "item" | "return";
  },
): Promise<void> {
  await client.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, $3, $4, 'received', 'Item received by OSA', $5)`,
    [
      input.finderId,
      input.itemId,
      input.requestId ?? null,
      input.kind,
      `OSA confirmed receipt of "${input.itemName}". Thank you for surrendering the item.`,
    ],
  );
}

export async function createDelegatedPostNotification(input: {
  userId: string;
  itemId: string;
  itemName: string;
  reportType: "lost" | "found";
}): Promise<void> {
  const typeLabel = input.reportType === "found" ? "found" : "lost";
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, NULL, 'item', 'published', 'OSA posted a report for you', $3)`,
    [
      input.userId,
      input.itemId,
      `OSA staff posted a ${typeLabel} item report "${input.itemName}" on your behalf.`,
    ],
  );
}

export async function createItemUpdatedByStaffNotification(input: {
  userId: string;
  itemId: string;
  itemName: string;
}): Promise<void> {
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, title, message
     ) VALUES ($1, $2, NULL, 'item', 'updated', 'Your item report was updated', $3)`,
    [
      input.userId,
      input.itemId,
      `OSA staff updated details on your item report "${input.itemName}".`,
    ],
  );
}

export async function createRoleChangedNotification(input: {
  userId: string;
  newRoleDisplay: string;
  audience?: NotificationAudience;
}): Promise<void> {
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, audience, title, message
     ) VALUES ($1, NULL, NULL, 'account', 'updated', $2, 'Account role updated', $3)`,
    [
      input.userId,
      input.audience ?? "user",
      `Your account role has been updated to ${input.newRoleDisplay} by an administrator.`,
    ],
  );
}

export async function createSuspensionLiftedNotification(input: {
  userId: string;
  audience?: NotificationAudience;
}): Promise<void> {
  await pool.query(
    `INSERT INTO notification (
       user_id, item_id, request_id, kind, event, audience, title, message
     ) VALUES ($1, NULL, NULL, 'account', 'updated', $2, 'Account suspension lifted', $3)`,
    [
      input.userId,
      input.audience ?? "user",
      "Your account suspension has been lifted by an administrator. You now have full access again.",
    ],
  );
}

/**
 * Purges confidential admin-only notifications (flag reports and admin review
 * submission alerts) when a staff/admin user is demoted to school_user.
 */
export async function purgeAdminNotificationsForUser(
  userId: string,
  client?: PoolClient,
): Promise<void> {
  const executor = client ?? pool;
  await executor.query(
    `DELETE FROM notification
     WHERE user_id = $1
       AND audience = 'admin'`,
    [userId],
  );
}

/**
 * Removes stale pending submission notifications when a user cancels/deletes
 * their pending claim or return request. For claims, also removes surrender
 * prompts if no other pending claims remain on the item.
 */
export async function cleanupNotificationsForDeletedRequest(
  client: PoolClient,
  requestId: string,
  itemId: string,
  kind: "claim" | "return",
): Promise<void> {
  await client.query(
    `DELETE FROM notification
     WHERE request_id = $1
       AND event = 'submitted'`,
    [requestId],
  );

  if (kind === "claim") {
    const { rows } = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM request
       WHERE item_id = $1 AND kind = 'claim' AND status = 'pending'`,
      [itemId],
    );
    if ((rows[0]?.count ?? 0) === 0) {
      await client.query(
        `DELETE FROM notification
         WHERE item_id = $1
           AND kind = 'claim'
           AND event = 'submitted'
           AND title IN ('Someone claimed your found item', 'Reminder: surrender found item to OSA')`,
        [itemId],
      );
    }
  }
}

/**
 * Removes stale open flag and pending submission notifications tied to an item
 * that is being deleted (either by admin moderation or 14-day expiry cleanup).
 */
export async function cleanupNotificationsForDeletedItem(
  itemId: string,
  client?: PoolClient,
): Promise<void> {
  const executor = client ?? pool;
  await executor.query(
    `DELETE FROM notification
     WHERE item_id = $1
       AND (
         kind = 'flag'
         OR (kind IN ('claim', 'return') AND event = 'submitted')
         OR (kind = 'item' AND event = 'expiring')
       )`,
    [itemId],
  );
}
