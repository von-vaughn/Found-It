import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  CannotRevokeOsaReceiptError,
  DuplicateItemFlagError,
  createItem,
  createItemFlag,
  deleteItem,
  dismissItemFlags,
  findActiveBuildingByName,
  findActiveCategoryById,
  findItemById,
  findItemImageForBlur,
  findItemOwner,
  listItemsPage,
  saveBlurredImageUrl,
  sendFinderReminder,
  updateItem,
  updateOsaReceipt,
} from '../repositories/item.repository';
import {
  cleanupNotificationsForDeletedItem,
  createAdminItemFlagNotifications,
  createDelegatedPostNotification,
  createItemDeletedNotification,
  createItemUpdatedByStaffNotification,
} from '../repositories/notification.repository';
import { recordAuditLog } from '../repositories/audit-log.repository';
import { findUserById, isUserSuspended } from '../repositories/user.repository';
import { REPORT_TYPES, type ReportType } from '../types/items';
import {
  fetchRemoteImageBuffer,
  generateBlurredImage,
  isTrustedImageUrl,
} from '../utils/image-blur';
import { parsePagination } from '../validation/pagination';
import { isDriveConfigured, uploadFileToDrive } from '../utils/google-drive';
import { pastOrTodayDateSchema } from '../validation/dates';

export { isTrustedImageUrl };

const itemDateSchema = pastOrTodayDateSchema;

const itemTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM');

const imageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine(isTrustedImageUrl, 'Image URL must come from approved storage.');

function isValidEmailOrPhone(value: string): boolean {
  const trimmed = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^[+\d\s().-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }
  return false;
}

const createItemSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  name: z.string().trim().min(2, 'Item name must be at least 2 characters').max(100),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  itemDate: itemDateSchema,
  itemTime: itemTimeSchema.optional(),
  categoryId: z.string().uuid('categoryId must be a UUID'),
  customCategory: z.union([z.string().trim().max(80), z.null()]).optional(),
  color: z.string().trim().min(1).max(50).optional(),
  building: z.string().trim().min(1).max(100).optional(),
  location: z.string().trim().min(1).max(500).optional(),
  importantDetails: z.string().trim().min(1).max(2000).optional(),
  image: imageUrlSchema.optional(),
  images: z.array(imageUrlSchema).max(10).optional(),
  blurredImage: imageUrlSchema.optional(),
  blurredImages: z.array(imageUrlSchema).max(10).optional(),
  postedAsStaff: z.boolean().optional(),
  ownerMode: z.enum(['account', 'guest']).optional(),
  ownerUserId: z.string().uuid('Invalid owner user ID').optional(),
  walkInOwner: z
    .object({
      fullName: z.string().trim().min(2, 'Owner full name must be at least 2 characters').max(100),
      schoolId: z.string().trim().min(5, 'Owner School ID must be at least 5 characters').max(30),
      contact: z
        .string()
        .trim()
        .min(5, 'Enter a valid email address or phone number')
        .max(150)
        .refine(isValidEmailOrPhone, 'Enter a valid email address or phone number'),
    })
    .optional(),
});

const updateItemSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  itemDate: itemDateSchema.optional(),
  itemTime: z.union([itemTimeSchema, z.literal(''), z.null()]).optional(),
  categoryId: z.string().uuid('categoryId must be a UUID').optional(),
  customCategory: z.union([z.string().trim().max(80), z.null()]).optional(),
  color: z.union([z.string().trim().max(50), z.null()]).optional(),
  importantDetails: z.union([z.string().trim().max(2000), z.null()]).optional(),
  building: z.union([z.string().trim().max(100), z.null()]).optional(),
  location: z.union([z.string().trim().max(500), z.null()]).optional(),
  image: imageUrlSchema.optional(),
  images: z.array(imageUrlSchema).max(10).optional(),
  blurredImage: imageUrlSchema.optional(),
  blurredImages: z.array(imageUrlSchema).max(10).optional(),
});

const updateOsaReceiptSchema = z.object({
  receivedByOsa: z.boolean(),
});

const flagItemSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Please provide at least 5 characters explaining the issue.')
    .max(500, 'Reason must be at most 500 characters.'),
});

const deleteItemSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Deletion reason must be at most 500 characters.')
    .optional(),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

function zodError(res: Response, error: z.ZodError): Response {
  return res.status(400).json({
    message: 'Validation failed',
    errors: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  });
}

function invalidId(res: Response, id: string): boolean {
  if (!UUID_RE.test(id)) {
    res.status(404).json({ message: 'Item not found.' });
    return true;
  }
  return false;
}

/** Staff and admins see reporter email and unblurred found-item images. */
function isAdminUser(req: Request): boolean {
  return req.user?.role === 'staff' || req.user?.role === 'admin';
}

function canManage(req: Request, reporterId: string): boolean {
  if (req.user!.sub === reporterId) return true;
  return req.user!.role === 'staff' || req.user!.role === 'admin';
}

const CUSTOM_CATEGORY_MIN = 2;
const CUSTOM_CATEGORY_MAX = 80;

function isOtherCategoryName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === 'other' || normalized === 'others';
}

function resolveCustomCategory(
  categoryName: string,
  customCategory: string | null | undefined,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (!isOtherCategoryName(categoryName)) {
    return { ok: true, value: null };
  }
  const trimmed = customCategory?.trim() ?? '';
  if (!trimmed) {
    return { ok: false, message: 'Specify the custom category when selecting Other.' };
  }
  if (trimmed.length < CUSTOM_CATEGORY_MIN) {
    return {
      ok: false,
      message: `Custom category must be at least ${CUSTOM_CATEGORY_MIN} characters.`,
    };
  }
  if (trimmed.length > CUSTOM_CATEGORY_MAX) {
    return {
      ok: false,
      message: `Custom category must be at most ${CUSTOM_CATEGORY_MAX} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

/** POST /api/items — any authenticated user (lost or found report) */
export async function createItemReport(req: Request, res: Response): Promise<void> {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const category = await findActiveCategoryById(parsed.data.categoryId);
  if (!category) {
    res.status(400).json({ message: 'Unknown categoryId.' });
    return;
  }
  const resolvedCustomCategory = resolveCustomCategory(category.name, parsed.data.customCategory);
  if (!resolvedCustomCategory.ok) {
    res.status(400).json({ message: resolvedCustomCategory.message });
    return;
  }
  const data = parsed.data;
  if (data.building) {
    const activeBuilding = await findActiveBuildingByName(data.building);
    if (!activeBuilding) {
      res.status(400).json({ message: 'Unknown or inactive building.' });
      return;
    }
  }
  let images = data.images;
  if (!images && data.image) {
    images = [data.image];
  }
  let blurredImages = data.blurredImages;
  if (!blurredImages && data.blurredImage) {
    blurredImages = [data.blurredImage];
  }
  // Never accept an unblurred original URL disguised as a blurredImage for found items
  if (images && blurredImages) {
    blurredImages = blurredImages.map((blurred, idx) =>
      blurred && images[idx] && blurred.trim() === images[idx].trim() ? '' : blurred,
    );
  }
  const isStaffDeskPost = isAdminUser(req) && Boolean(data.postedAsStaff);
  let reporterId = req.user!.sub;
  let postedAsStaff = isStaffDeskPost;
  let walkInOwner: { fullName: string; schoolId: string; contact: string } | null = null;
  let delegatedOwnerLabel: string | null = null;

  if (isStaffDeskPost && (data.reportType === 'lost' || data.reportType === 'found')) {
    const personRole = data.reportType === 'found' ? 'finder' : 'owner';
    if (data.ownerMode === 'account') {
      if (!data.ownerUserId) {
        res.status(400).json({ message: `Select a registered School User account for this ${data.reportType} item.` });
        return;
      }
      const ownerUser = await findUserById(data.ownerUserId);
      if (
        !ownerUser ||
        !ownerUser.isActive ||
        !ownerUser.isVerified ||
        isUserSuspended(ownerUser) ||
        ownerUser.role !== 'school_user'
      ) {
        res.status(400).json({ message: `Selected ${personRole} must be an active, verified School User account.` });
        return;
      }
      reporterId = ownerUser.id;
      // Attributed to the School User so it appears in their Profile and notifies them.
      postedAsStaff = false;
      delegatedOwnerLabel = `${ownerUser.name}${ownerUser.schoolId ? ` (ID ${ownerUser.schoolId})` : ''}`;
    } else if (data.ownerMode === 'guest') {
      if (!data.walkInOwner) {
        res.status(400).json({ message: `Provide the walk-in ${personRole} name, School ID, and email or phone number.` });
        return;
      }
      walkInOwner = data.walkInOwner;
      postedAsStaff = true;
      delegatedOwnerLabel = `${data.walkInOwner.fullName} (ID ${data.walkInOwner.schoolId}, walk-in)`;
    }
  }

  const { id } = await createItem({
    reporterId,
    ...data,
    customCategory: resolvedCustomCategory.value,
    images,
    blurredImages,
    postedAsStaff,
    walkInOwner,
    receivedByOsa: isStaffDeskPost && data.reportType === 'found',
  });
  const item = await findItemById(id, isAdminUser(req), req.user!.sub);
  if (isStaffDeskPost && item) {
    if (data.ownerMode === 'account' && reporterId !== req.user!.sub) {
      await createDelegatedPostNotification({
        userId: reporterId,
        itemId: item.id,
        itemName: item.name,
        reportType: data.reportType,
      });
    }
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'created',
      entityType: 'item',
      entityId: item.id,
      summary: delegatedOwnerLabel
        ? `Posted ${data.reportType} item "${item.name}" on behalf of ${delegatedOwnerLabel}`
        : `Posted ${item.reportType} item "${item.name}" at OSA desk`,
    });
  }
  res.status(201).json({ message: 'Item report submitted.', item });
}

/** GET /api/items — any user or guest (admins see reporter emails and unblurred found photos). Filters: reportType, categoryId, search, mine, flagged */
export async function getAllItems(req: Request, res: Response): Promise<void> {
  const reportType =
    typeof req.query.reportType === 'string' ? (req.query.reportType as ReportType) : undefined;
  const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const mine = req.query.mine === 'true' && req.user ? req.user.sub : undefined;
  const flaggedOnly = req.query.flagged === 'true' && isAdminUser(req);
  if (reportType && !REPORT_TYPES.includes(reportType)) {
    res.status(400).json({ message: `Invalid reportType. Allowed: ${REPORT_TYPES.join(', ')}` });
    return;
  }
  if (categoryId && !UUID_RE.test(categoryId)) {
    res.status(400).json({ message: 'Invalid categoryId. Must be a UUID.' });
    return;
  }
  const viewerId = req.user?.sub ?? '';
  const pagination = parsePagination(req.query, { limit: 200, maxLimit: 200 });
  const { items, hasMore } = await listItemsPage(
    {
      reportType,
      categoryId,
      search,
      reporterId: mine,
      excludeStaffPosts: Boolean(mine),
      flaggedOnly,
    },
    isAdminUser(req),
    viewerId,
    pagination,
  );
  res.json({ items, count: items.length, hasMore });
}

/** GET /api/items/:id — any user or guest */
export async function getItemById(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const viewerId = req.user?.sub ?? '';
  const item = await findItemById(id, isAdminUser(req), viewerId);
  if (!item) {
    res.status(404).json({ message: 'Item not found.' });
    return;
  }
  res.json({ item });
}

/** PATCH /api/items/:id — owner or admin+ (name/description/date/category only) */
export async function updateItemReport(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = updateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ message: 'Nothing to update.' });
    return;
  }
  const owner = await findItemOwner(id);
  if (!owner) {
    res.status(404).json({ message: 'Item not found.' });
    return;
  }
  if (!canManage(req, owner.reporterId)) {
    res.status(403).json({ message: 'You can only edit your own reports.' });
    return;
  }
  if (owner.hasResolvedRequest) {
    res.status(409).json({
      message: 'Cannot edit a report with an approved, claimed, or returned request.',
    });
    return;
  }
  if (!isAdminUser(req) && owner.hasPendingRequest) {
    res.status(409).json({
      message: 'Cannot edit a report while there are pending requests on it.',
    });
    return;
  }
  let targetCategoryName = owner.categoryName;
  if (parsed.data.categoryId) {
    const category = await findActiveCategoryById(parsed.data.categoryId);
    if (!category) {
      res.status(400).json({ message: 'Unknown categoryId.' });
      return;
    }
    targetCategoryName = category.name;
  }
  const shouldResolveCustomCategory =
    parsed.data.categoryId !== undefined || parsed.data.customCategory !== undefined;
  let customCategoryUpdate: string | null | undefined;
  if (shouldResolveCustomCategory) {
    const candidateCustomCategory =
      parsed.data.customCategory !== undefined ? parsed.data.customCategory : owner.customCategory;
    const resolvedCustomCategory = resolveCustomCategory(
      targetCategoryName,
      candidateCustomCategory,
    );
    if (!resolvedCustomCategory.ok) {
      res.status(400).json({ message: resolvedCustomCategory.message });
      return;
    }
    customCategoryUpdate = resolvedCustomCategory.value;
  }
  const data = parsed.data;
  if (data.building) {
    const activeBuilding = await findActiveBuildingByName(data.building);
    if (!activeBuilding) {
      res.status(400).json({ message: 'Unknown or inactive building.' });
      return;
    }
  }
  let images = data.images;
  if (!images && data.image !== undefined) {
    images = data.image ? [data.image] : [];
  }
  let blurredImages = data.blurredImages;
  if (!blurredImages && data.blurredImage !== undefined) {
    blurredImages = data.blurredImage ? [data.blurredImage] : [];
  }
  if (images && blurredImages) {
    blurredImages = blurredImages.map((blurred, idx) =>
      blurred && images[idx] && blurred.trim() === images[idx].trim() ? '' : blurred,
    );
  }
  const updated = await updateItem(
    id,
    {
      ...data,
      ...(customCategoryUpdate !== undefined ? { customCategory: customCategoryUpdate } : {}),
      images,
      blurredImages,
    },
    isAdminUser(req),
    req.user!.sub,
  );
  if (updated && !owner.postedAsStaff && owner.reporterId !== req.user!.sub) {
    await createItemUpdatedByStaffNotification({
      userId: owner.reporterId,
      itemId: id,
      itemName: updated.name,
    });
  }
  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'updated',
    entityType: 'item',
    entityId: id,
    summary: `Updated item report "${updated?.name ?? owner.name}"`,
  });
  res.json({ message: 'Item report updated.', item: updated });
}

/** PATCH /api/items/:id/osa-receipt — admin-only found-item custody update. */
export async function updateItemOsaReceipt(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = updateOsaReceiptSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const owner = await findItemOwner(id);
  if (owner && !owner.postedAsStaff && owner.reporterId === req.user!.sub) {
    res.status(403).json({
      message:
        'You cannot update OSA receipt status on your own personal post. Another staff member or admin must verify it.',
    });
    return;
  }
  let updated;
  const receiptMeta = { changed: false };
  try {
    updated = await updateOsaReceipt(id, parsed.data.receivedByOsa, req.user!.sub, receiptMeta);
  } catch (err) {
    if (err instanceof CannotRevokeOsaReceiptError) {
      res.status(409).json({ message: err.message });
      return;
    }
    throw err;
  }
  if (!updated) {
    res.status(404).json({ message: 'Found item report not found.' });
    return;
  }
  if (receiptMeta.changed) {
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'updated',
      entityType: 'item',
      entityId: id,
      summary: `Marked "${updated.name}" as ${parsed.data.receivedByOsa ? 'received by OSA' : 'awaiting OSA'}`,
    });
  }
  res.json({ message: 'OSA receipt status updated.', item: updated });
}

/** DELETE /api/items/:id — owner or admin+ */
export async function removeItemReport(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = deleteItemSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const owner = await findItemOwner(id);
  if (!owner) {
    res.status(404).json({ message: 'Item not found.' });
    return;
  }
  if (!canManage(req, owner.reporterId)) {
    res.status(403).json({ message: 'You can only delete your own reports.' });
    return;
  }
  const isDeletingOthersReport = owner.reporterId !== req.user!.sub;
  const reason = parsed.data.reason?.trim() || undefined;
  if (isDeletingOthersReport && !reason) {
    res.status(400).json({ message: 'Please provide a reason for deleting this report.' });
    return;
  }
  if (owner.hasResolvedRequest) {
    res.status(409).json({
      message: 'Cannot delete a report with an approved, claimed, or returned request.',
    });
    return;
  }
  if (owner.hasPendingRequest) {
    res.status(409).json({
      message:
        'Cannot delete a report while there are pending requests on it. Resolve all pending claims or return requests first.',
    });
    return;
  }
  await cleanupNotificationsForDeletedItem(id);
  await deleteItem(id);
  if (isDeletingOthersReport && reason && !owner.postedAsStaff) {
    await createItemDeletedNotification({
      userId: owner.reporterId,
      itemName: owner.name,
      reason,
      actorRole: req.user!.role === 'staff' ? 'staff' : 'admin',
    });
  }
  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'deleted',
    entityType: 'item',
    entityId: id,
    summary: reason
      ? `Deleted item report "${owner.name}" (Reason: ${reason})`
      : `Deleted item report "${owner.name}"`,
  });
  res.json({ message: 'Item report deleted.' });
}

/** POST /api/items/:id/flag — report a post to admins */
export async function flagItemReport(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = flagItemSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const owner = await findItemOwner(id);
  if (!owner) {
    res.status(404).json({ message: 'Item not found.' });
    return;
  }
  if (owner.reporterId === req.user!.sub) {
    res.status(400).json({ message: 'You cannot report your own post.' });
    return;
  }
  try {
    await createItemFlag(id, req.user!.sub, parsed.data.reason);
  } catch (err) {
    if (err instanceof DuplicateItemFlagError) {
      res.status(409).json({ message: err.message });
      return;
    }
    throw err;
  }
  await createAdminItemFlagNotifications({
    itemId: id,
    itemName: owner.name,
    reporterId: req.user!.sub,
    reason: parsed.data.reason,
  });
  res.status(201).json({ message: 'Post reported to admin.' });
}

/** PATCH /api/items/:id/flags/dismiss — dismiss all open flags on an item (admin+) */
export async function dismissItemFlagsReport(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const owner = await findItemOwner(id);
  if (!owner) {
    res.status(404).json({ message: 'Item not found.' });
    return;
  }
  const dismissedCount = await dismissItemFlags(id, req.user!.sub);
  if (dismissedCount > 0) {
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'updated',
      entityType: 'item',
      entityId: id,
      summary: `Dismissed ${dismissedCount} flag(s) on item report "${owner.name}"`,
    });
  }
  const updated = await findItemById(id, true, req.user!.sub);
  res.json({ message: 'Flags dismissed.', dismissedCount, item: updated });
}

/** POST /api/items/:id/remind-finder — OSA manual surrender reminder (3-hour cooldown). */
export async function remindItemFinder(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;

  const result = await sendFinderReminder(id);
  if (result.status === 'not_found') {
    res.status(404).json({ message: 'Found item report not found.' });
    return;
  }
  if (result.status === 'already_received') {
    res.status(409).json({ message: 'This item has already been received by OSA.' });
    return;
  }
  if (result.status === 'no_pending_claims') {
    res.status(409).json({
      message: 'A reminder can only be sent when there is at least one pending claim.',
    });
    return;
  }
  if (result.status === 'not_school_finder') {
    res.status(409).json({
      message: 'This post was not submitted by an active student finder.',
    });
    return;
  }
  if (result.status === 'cooldown') {
    res.status(429).json({
      message: 'A reminder was already sent within the last 3 hours. Please try again later.',
      nextAllowedAt: result.nextAllowedAt,
    });
    return;
  }

  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'updated',
    entityType: 'item',
    entityId: id,
    summary: `Sent OSA surrender reminder to finder for "${result.itemName}"`,
  });
  res.json({
    message: 'Reminder sent to the finder.',
    lastFinderReminderAt: result.lastFinderReminderAt,
  });
}

/**
 * GET /api/items/:id/image/blurred — Dynamic streaming fallback.
 * Generates and streams genuinely blurred image bytes directly if a found item
 * did not have a pre-stored blurred URL.
 */
export async function getBlurredItemImage(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;

  const rawIndex = typeof req.query.index === 'string' ? Number.parseInt(req.query.index, 10) : 0;
  if (!Number.isFinite(rawIndex) || rawIndex < 0 || rawIndex >= 20) {
    res.status(400).json({ message: 'Invalid image index.' });
    return;
  }
  const imageIndex = rawIndex;

  const imgData = await findItemImageForBlur(id, imageIndex);
  if (!imgData || !imgData.imageUrl || imgData.reportType !== 'found') {
    res.status(404).json({ message: 'Image not found.' });
    return;
  }

  // Only redirect to vetted Drive HTTPS URLs (prevents open redirects)
  if (
    imgData.blurredImageUrl &&
    imgData.blurredImageUrl.startsWith('https://') &&
    isTrustedImageUrl(imgData.blurredImageUrl)
  ) {
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    res.redirect(imgData.blurredImageUrl);
    return;
  }

  if (!imgData.imageUrl.startsWith('https://') || !isTrustedImageUrl(imgData.imageUrl)) {
    res.status(400).json({ message: 'Untrusted source image URL.' });
    return;
  }

  try {
    const remoteBuffer = await fetchRemoteImageBuffer(imgData.imageUrl);
    const blurredBuffer = await generateBlurredImage(remoteBuffer);

    // Asynchronously save to Drive for future requests
    if (isDriveConfigured()) {
      uploadFileToDrive({
        name: `blurred-${Date.now()}-${id}.jpg`,
        mimeType: 'image/jpeg',
        content: blurredBuffer,
      })
        .then((uploaded) => saveBlurredImageUrl(imgData.id, uploaded.directUrl))
        .catch((err) => console.warn('[Blur Fallback] Failed to save to Drive:', err));
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    res.send(blurredBuffer);
  } catch (err) {
    console.error('[Blur Fallback] Error generating blurred image:', err);
    res.status(500).json({ message: 'Failed to process blurred image.' });
  }
}
