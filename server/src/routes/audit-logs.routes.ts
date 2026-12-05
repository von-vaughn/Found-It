import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db';
import { authenticate } from '../middleware/authenticate';
import { requireAdmin, requireStaff } from '../middleware/authorize';
import { listAuditLogs, recordAuditLog } from '../repositories/audit-log.repository';

const router = Router();

const viewImportantDetailsSchema = z.object({
  entityType: z.enum(['item', 'claim', 'return']),
  entityId: z.string().uuid(),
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

  const { entityType, entityId } = parsed.data;
  let resolvedName: string | null = null;
  if (entityType === 'item') {
    const { rows } = await pool.query<{ name: string }>(`SELECT name FROM item WHERE id = $1`, [entityId]);
    resolvedName = rows[0]?.name ?? null;
  } else {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT i.name
       FROM request rq
       JOIN item i ON i.id = rq.item_id
       WHERE rq.id = $1 AND rq.kind = $2`,
      [entityId, entityType],
    );
    resolvedName = rows[0]?.name ?? null;
  }

  if (!resolvedName) {
    res.status(404).json({ message: 'Target record not found.' });
    return;
  }

  const label = `"${resolvedName.trim()}"`;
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
