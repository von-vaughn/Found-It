import type { Request, Response } from "express";
import { z } from "zod";
import {
  AnotherClaimAlreadyApprovedError,
  CannotReviewOwnPostError,
  countRejectedClaimsForUserAndItem,
  createClaim,
  createWalkInClaim,
  deleteClaim,
  findAdminRequestById,
  findClaimForUserById,
  findClaimableItem,
  findClaimForUserAndItem,
  findItemEventTiming,
  listAllClaimsPage,
  listClaimsByUser,
  PhysicalItemNotReceivedError,
  findActiveSchoolUserBySchoolId,
  searchActiveSchoolUsers,
  updateClaim,
  updateClaimStatusById,
  WalkInClaimError,
} from "../repositories/request.repository";
import { recordAuditLog } from "../repositories/audit-log.repository";
import { minutesApart, reportMoment } from "../utils/item-matching";
import {
  createClaimSchema,
  createWalkInClaimSchema,
  updateClaimSchema,
} from "../validation/claims";
import { parsePagination } from "../validation/pagination";
import { UUID_RE } from "../validation/dates";

const MAX_REJECTED_CLAIMS_PER_ITEM = 2;

export function isLostAfterFound(
  lostDate: string,
  lostTime: string | null | undefined,
  foundDate: string,
  foundTime: string | null | undefined,
): boolean {
  const lostMoment = reportMoment(lostDate, lostTime);
  const foundMoment = reportMoment(foundDate, foundTime);
  if (!lostMoment || !foundMoment) return false;
  return minutesApart(lostMoment, foundMoment) < 0;
}

function zodError(res: Response, error: z.ZodError): Response {
  return res.status(400).json({
    message: "Validation failed",
    errors: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}

function requestIdParam(req: Request): string | null {
  return typeof req.params.id === "string" && UUID_RE.test(req.params.id)
    ? req.params.id
    : null;
}

const adminClaimStatusSchema = z
  .object({
    status: z.enum(["approved", "rejected", "claimed", "returned"]),
    reason: z
      .string()
      .trim()
      .max(500, "Rejection reason must be at most 500 characters.")
      .optional(),
    instructions: z
      .string()
      .trim()
      .max(500, "Approval instructions must be at most 500 characters.")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === "rejected" && (!data.reason || data.reason.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Please provide a reason for rejecting this claim request.",
      });
    }
    if (
      data.status === "approved" &&
      (!data.instructions || data.instructions.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["instructions"],
        message: "Please provide instructions for approving this claim request.",
      });
    }
  });

/** POST /api/claims — submit an ownership claim on a found item. */
export async function submitClaim(req: Request, res: Response): Promise<void> {
  const parsed = createClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  const item = await findClaimableItem(parsed.data.itemId);
  if (!item) {
    res.status(404).json({ message: "Item not found." });
    return;
  }
  if (item.reportType !== "found") {
    res.status(400).json({ message: "Claims can only be filed on found items." });
    return;
  }
  if (item.reporterId === req.user!.sub) {
    res.status(400).json({ message: "You cannot claim your own report." });
    return;
  }
  if (
    isLostAfterFound(
      parsed.data.dateLost,
      parsed.data.timeLost,
      item.itemDate,
      item.itemTime,
    )
  ) {
    res.status(400).json({
      message: "Date and time lost cannot be after when the item was found.",
    });
    return;
  }

  const existingClaim = await findClaimForUserAndItem(
    req.user!.sub,
    parsed.data.itemId,
  );
  if (existingClaim) {
    res
      .status(409)
      .json({ message: "You already submitted a claim for this item." });
    return;
  }

  const rejectedAttempts = await countRejectedClaimsForUserAndItem(
    req.user!.sub,
    parsed.data.itemId,
  );
  if (rejectedAttempts >= MAX_REJECTED_CLAIMS_PER_ITEM) {
    res.status(409).json({
      message:
        "You have reached the maximum number of claim attempts for this item.",
    });
    return;
  }

  const claim = await createClaim({ userId: req.user!.sub, ...parsed.data });
  if (!claim) {
    res
      .status(409)
      .json({ message: "You already submitted a claim for this item." });
    return;
  }
  res.status(201).json({ message: "Claim request submitted.", claim });
}

/** GET /api/claims — the signed-in user's own claim requests. */
export async function getMyClaims(req: Request, res: Response): Promise<void> {
  const claims = await listClaimsByUser(req.user!.sub);
  res.json({ claims, count: claims.length });
}

/** GET /api/claims/admin — every ownership claim (staff+). */
export async function getAllClaims(req: Request, res: Response): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 500, maxLimit: 500 });
  const { items: claims, hasMore } = await listAllClaimsPage(pagination);
  res.json({ claims, count: claims.length, hasMore });
}

/** GET /api/claims/admin/:id — single ownership claim detail (staff+). */
export async function getAdminClaimById(req: Request, res: Response): Promise<void> {
  const claimId = requestIdParam(req);
  if (!claimId) {
    res.status(400).json({ message: "Invalid claim ID." });
    return;
  }
  const claim = await findAdminRequestById(claimId, "claim");
  if (!claim) {
    res.status(404).json({ message: "Claim not found." });
    return;
  }
  res.json({ claim });
}

/** GET /api/claims/admin/school-users — check exact schoolId or search active school users (staff+). */
export async function searchClaimantSchoolUsers(
  req: Request,
  res: Response,
): Promise<void> {
  if (typeof req.query.schoolId === "string") {
    const match = await findActiveSchoolUserBySchoolId(req.query.schoolId);
    res.json({
      exists: Boolean(match),
      userId: match?.id ?? null,
      user: match ?? null,
    });
    return;
  }
  const search = typeof req.query.search === "string" ? req.query.search : "";
  const users = await searchActiveSchoolUsers(search, 20);
  res.json({ users, count: users.length });
}

/** POST /api/claims/admin/walk-in — record and complete a walk-in claim at OSA (staff+). */
export async function submitWalkInClaim(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = createWalkInClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  let claim;
  try {
    claim = await createWalkInClaim({
      ...parsed.data,
      releasedByUserId: req.user!.sub,
    });
  } catch (error) {
    if (error instanceof WalkInClaimError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    if (
      error instanceof PhysicalItemNotReceivedError ||
      error instanceof AnotherClaimAlreadyApprovedError
    ) {
      res.status(409).json({ message: error.message });
      return;
    }
    throw error;
  }

  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: "claimed",
    entityType: "claim",
    entityId: claim.id,
    summary: `Recorded walk-in claim for "${claim.item}" (${claim.claimant}${claim.schoolId ? `, ID ${claim.schoolId}` : ""})`,
  });

  res.status(201).json({
    message: "Walk-in claim recorded and item marked as claimed.",
    claim,
  });
}

/** PATCH /api/claims/admin/:id/status — update a claim decision (admin+). */
export async function updateAdminClaimStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = adminClaimStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const requestId = requestIdParam(req);
  if (!requestId) {
    res.status(400).json({ message: "Invalid claim request ID." });
    return;
  }
  let claim;
  try {
    claim = await updateClaimStatusById(
      requestId,
      parsed.data.status,
      parsed.data.reason,
      parsed.data.instructions,
      req.user!.sub,
    );
  } catch (error) {
    if (error instanceof CannotReviewOwnPostError) {
      res.status(403).json({ message: error.message });
      return;
    }
    if (
      error instanceof PhysicalItemNotReceivedError ||
      error instanceof AnotherClaimAlreadyApprovedError
    ) {
      res.status(409).json({ message: error.message });
      return;
    }
    throw error;
  }
  if (!claim) {
    res.status(409).json({
      message: "This claim is no longer waiting for that decision.",
    });
    return;
  }
  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: parsed.data.status,
    entityType: "claim",
    entityId: claim.id,
    summary:
      parsed.data.status === "rejected" && parsed.data.reason
        ? `Marked claim for "${claim.item}" (${claim.claimant}) as rejected: ${parsed.data.reason}`
        : `Marked claim for "${claim.item}" (${claim.claimant}) as ${parsed.data.status}`,
  });
  res.json({ message: "Claim status updated.", claim });
}

/** PATCH /api/claims/:id — edit the signed-in user's pending claim. */
export async function updateMyClaim(req: Request, res: Response): Promise<void> {
  const parsed = updateClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  const requestId = requestIdParam(req);
  if (!requestId) {
    res.status(400).json({ message: "Invalid claim request ID." });
    return;
  }
  const existing = await findClaimForUserById(req.user!.sub, requestId);
  if (!existing) {
    res.status(404).json({ message: "Claim request not found." });
    return;
  }
  if (existing.status !== "pending") {
    res.status(409).json({ message: "Only pending claim requests can be edited." });
    return;
  }
  const itemTiming = await findItemEventTiming(existing.itemId);
  if (
    itemTiming &&
    isLostAfterFound(
      parsed.data.dateLost,
      parsed.data.timeLost,
      itemTiming.itemDate,
      itemTiming.itemTime,
    )
  ) {
    res.status(400).json({
      message: "Date and time lost cannot be after when the item was found.",
    });
    return;
  }

  const claim = await updateClaim(req.user!.sub, requestId, parsed.data);
  if (!claim) {
    res.status(409).json({ message: "This claim request is no longer pending." });
    return;
  }
  res.json({ message: "Claim request updated.", claim });
}

/** DELETE /api/claims/:id — delete the signed-in user's pending claim. */
export async function deleteMyClaim(req: Request, res: Response): Promise<void> {
  const requestId = requestIdParam(req);
  if (!requestId) {
    res.status(400).json({ message: "Invalid claim request ID." });
    return;
  }
  const existing = await findClaimForUserById(req.user!.sub, requestId);
  if (!existing) {
    res.status(404).json({ message: "Claim request not found." });
    return;
  }
  if (existing.status !== "pending") {
    res.status(409).json({ message: "Only pending claim requests can be deleted." });
    return;
  }

  const deleted = await deleteClaim(req.user!.sub, requestId);
  if (!deleted) {
    res.status(409).json({ message: "This claim request is no longer pending." });
    return;
  }
  res.json({ message: "Claim request deleted." });
}
