import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  actionLabel,
  entityTypeLabel,
  filterAuditLogs,
  getAuditEntityTarget,
  type AuditLogEntry,
} from "./auditLogFilters.ts";

const sampleLogs: AuditLogEntry[] = [
  {
    id: "log-1",
    actorId: "u-1",
    actorName: "Alice Admin",
    actorRole: "admin",
    action: "approved",
    entityType: "claim",
    entityId: "claim-123",
    summary: "Approved claim for Black Wallet",
    createdAt: "2026-12-01T09:30:00.000Z",
  },
  {
    id: "log-2",
    actorId: "u-2",
    actorName: "Sam Staff",
    actorRole: "staff",
    action: "updated",
    entityType: "item",
    entityId: "item-456",
    summary: "Marked item received by OSA",
    createdAt: "2026-12-05T08:00:00.000Z",
  },
  {
    id: "log-3",
    actorId: "u-1",
    actorName: "Alice Admin",
    actorRole: "admin",
    action: "deleted",
    entityType: "item",
    entityId: "item-789",
    summary: "Deleted duplicate post",
    createdAt: "2026-12-08T08:00:00.000Z",
  },
];

describe("auditLogFilters", () => {
  it("formats action and entity labels", () => {
    assert.equal(actionLabel("approved"), "Approved");
    assert.equal(entityTypeLabel("return"), "Return");
  });

  it("filters by role", () => {
    const staffOnly = filterAuditLogs(sampleLogs, {
      query: "",
      action: "All actions",
      entityType: "All types",
      role: "staff",
    });
    assert.deepEqual(
      staffOnly.map((l) => l.id),
      ["log-2"],
    );
  });

  it("filters by date range inclusive", () => {
    const inRange = filterAuditLogs(sampleLogs, {
      query: "",
      action: "All actions",
      entityType: "All types",
      dateFrom: "2026-12-02",
      dateTo: "2026-12-06",
    });
    assert.deepEqual(
      inRange.map((l) => l.id),
      ["log-2"],
    );
  });

  it("resolves clickable entity targets and omits deleted records", () => {
    assert.deepEqual(getAuditEntityTarget(sampleLogs[0]), {
      to: "/admin/claims/claim-123",
      label: "Open claim",
    });
    assert.deepEqual(getAuditEntityTarget(sampleLogs[1]), {
      to: "/admin/items?item=item-456",
      label: "Open item",
    });
    assert.equal(getAuditEntityTarget(sampleLogs[2]), null);
  });
});
