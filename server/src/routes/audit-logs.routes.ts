import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate';
import { requireAdmin, requireStaff } from '../middleware/authorize';
import { listAuditLogs, recordAuditLog } from '../repositories/audit-log.repository';

const router = Router();

const viewImportantDetailsSchema = z.object({
  entityType: z.enum(['item', 'claim', 'return']),
  entityId: z.string().trim().min(1).max(100),
  itemTitle: z.string().trim().max(200).optional(),
});

/** GET /api/audit-logs — admin only. */
router.get('/', authenticate, requireAdmin, async (req, res) => {
  const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 500;
  const limit = Number.isFinite(rawLimit) ? rawLimit : 500;
  const logs = await listAuditLogs(limit);
  res.json({ logs, count: logs.length });
});

/** POST /api/audit-logs/important-details-view — records when staff/admin views Important Details. */
router.post('/important-details-view', authenticate, requireStaff, async (req, res) => {
  const parsed = viewImportantDetailsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Invalid audit payload.' });
    return;
  }

  const { entityType, entityId, itemTitle } = parsed.data;
  const label = itemTitle?.trim() ? `"${itemTitle.trim()}"` : entityId;
  const summary =
    entityType === 'item'
      ? `Viewed important details for item ${label}.`
      : entityType === 'claim'
        ? `Viewed important details for claim request on ${label}.`
        : `Viewed important details for return request on ${label}.`;

  const entry = await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'viewed',
    entityType,
    entityId,
    summary,
  });

  res.status(201).json({ log: entry });
});

export default router;
