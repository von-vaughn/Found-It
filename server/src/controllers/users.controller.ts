import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  createUser,
  deactivateUnlistedSchoolUsers,
  deleteUser,
  findUserByEmail,
  findUserById,
  isUserSuspended,
  listUsersPage,
  normalizeSchoolId,
  runWithActiveAdminGuard,
  setUserActive,
  setUserSuspension,
  updateUserRole,
} from '../repositories/user.repository';
import { recordAuditLog } from '../repositories/audit-log.repository';
import {
  createRoleChangedNotification,
  createSuspensionLiftedNotification,
  purgeAdminNotificationsForUser,
} from '../repositories/notification.repository';
import { revokeAllUserTokens } from '../repositories/refresh-token.repository';
import { ROLES, type Role } from '../types/roles';
import { hashPassword } from '../utils/password';
import { parsePagination } from '../validation/pagination';

const roleSchema = z.object({ role: z.enum(ROLES) });
const activeSchema = z.object({ isActive: z.boolean() });
const suspendSchema = z.discriminatedUnion('suspended', [
  z.object({
    suspended: z.literal(true),
    durationDays: z.number().int().min(1).max(365).optional(),
    suspendedUntil: z.string().datetime({ offset: true }).optional(),
    reason: z
      .string()
      .trim()
      .min(3, 'Suspension reason must be at least 3 characters.')
      .max(500, 'Suspension reason must be at most 500 characters.'),
  }),
  z.object({
    suspended: z.literal(false),
  }),
]);

const ROLE_RANK: Record<Role, number> = {
  school_user: 0,
  staff: 1,
  admin: 2,
};

function roleDisplay(role: Role): string {
  if (role === 'admin') return 'Admin';
  if (role === 'staff') return 'Staff';
  return 'School user';
}
const createAdminSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100)
    .refine((name) => {
      const [firstName, ...lastNameParts] = name.split(/\s+/);
      const lastName = lastNameParts.join(' ') || firstName;
      return firstName.length <= 50 && lastName.length <= 50;
    }, 'Each part of the name must be at most 50 characters'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password cannot exceed 72 bytes')
    .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
      message: 'Password cannot exceed 72 bytes',
    }),
  role: z.enum(['staff', 'admin']),
}).strict();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

function invalidId(res: Response, id: string): boolean {
  if (!UUID_RE.test(id)) {
    res.status(404).json({ message: 'User not found.' });
    return true;
  }
  return false;
}

/** POST /api/users — admin only */
export async function createAdminUser(req: Request, res: Response): Promise<void> {
  const parsed = createAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: 'Validation failed.',
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  const { name, email, password, role } = parsed.data;
  if (await findUserByEmail(email)) {
    res.status(409).json({ message: 'An account with this email already exists.' });
    return;
  }

  const [firstName, ...lastNameParts] = name.split(/\s+/);
  const lastName = lastNameParts.join(' ') || firstName;
  let created: Awaited<ReturnType<typeof createUser>>;
  try {
    created = await createUser({
      firstName,
      lastName,
      email,
      passwordHash: await hashPassword(password),
      role,
      isVerified: true,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      res.status(409).json({ message: 'An account with this email already exists.' });
      return;
    }
    throw error;
  }

  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'created',
    entityType: 'user',
    entityId: created.id,
    summary: `Created ${roleDisplay(role)} account for ${created.email}`,
  });

  res.status(201).json({
    message: 'Account created.',
    user: { ...created, reportCount: 0 },
  });
}

/** GET /api/users — admin only */
export async function getAllUsers(req: Request, res: Response): Promise<void> {
  const role = typeof req.query.role === 'string' ? (req.query.role as Role) : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  if (role && !ROLES.includes(role)) {
    res.status(400).json({ message: `Invalid role filter. Allowed: ${ROLES.join(', ')}` });
    return;
  }
  const pagination = parsePagination(req.query, { limit: 200, maxLimit: 200 });
  const { users, hasMore } = await listUsersPage({ role, search }, pagination);
  res.json({ users, count: users.length, hasMore });
}

/** GET /api/users/:id — self or admin */
export async function getUserById(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const isSelf = req.user!.sub === id;
  const isAdmin = req.user!.role === 'admin';
  if (!isSelf && !isAdmin) {
    res.status(403).json({ message: 'Forbidden.' });
    return;
  }
  const target = isSelf && req.authUser ? req.authUser : await findUserById(id);
  if (!target) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  res.json({ user: target });
}

/**
 * PATCH /api/users/:id/role — admin only.
 * Guards: cannot change own role; cannot promote deactivated accounts; cannot demote the last active admin.
 */
export async function changeUserRole(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: `Invalid role. Allowed: ${ROLES.join(', ')}` });
    return;
  }
  const target = await findUserById(id);
  if (!target) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  if (target.id === req.user!.sub) {
    res.status(400).json({ message: 'You cannot change your own role.' });
    return;
  }
  if (parsed.data.role === 'admin' && target.role !== 'admin') {
    res.status(403).json({ message: 'Users cannot be promoted to Admin.' });
    return;
  }
  if (!target.isActive && ROLE_RANK[parsed.data.role] > ROLE_RANK[target.role]) {
    res.status(400).json({
      message: 'Deactivated accounts cannot be promoted. Activate the account first.',
    });
    return;
  }
  if (isUserSuspended(target) && ROLE_RANK[parsed.data.role] > ROLE_RANK[target.role]) {
    res.status(400).json({
      message: 'Suspended accounts cannot be promoted. Lift the suspension first.',
    });
    return;
  }
  if (target.role === 'admin' && parsed.data.role !== 'admin') {
    const updated = await runWithActiveAdminGuard(async (count, client) => {
      if (target.isActive && count <= 1) return null;
      return updateUserRole(target.id, parsed.data.role, client);
    });
    if (!updated) {
      res.status(400).json({ message: 'Cannot demote the last active admin.' });
      return;
    }
    await revokeAllUserTokens(target.id);
    if (parsed.data.role === 'school_user') {
      await purgeAdminNotificationsForUser(target.id);
    }
    await createRoleChangedNotification({
      userId: target.id,
      newRoleDisplay: roleDisplay(parsed.data.role),
      audience: parsed.data.role === 'school_user' ? 'user' : 'admin',
    });
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'updated',
      entityType: 'user',
      entityId: target.id,
      summary: `Changed role for ${target.email} from ${roleDisplay(target.role)} to ${roleDisplay(parsed.data.role)}`,
    });
    res.json({ message: `Role updated to ${roleDisplay(parsed.data.role)}.`, user: updated });
    return;
  }
  const updated = await updateUserRole(target.id, parsed.data.role);
  if (updated && target.role !== parsed.data.role) {
    await revokeAllUserTokens(target.id);
    if (target.role !== 'school_user' && parsed.data.role === 'school_user') {
      await purgeAdminNotificationsForUser(target.id);
    }
    await createRoleChangedNotification({
      userId: target.id,
      newRoleDisplay: roleDisplay(parsed.data.role),
      audience: parsed.data.role === 'school_user' ? 'user' : 'admin',
    });
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'updated',
      entityType: 'user',
      entityId: target.id,
      summary: `Changed role for ${target.email} from ${roleDisplay(target.role)} to ${roleDisplay(parsed.data.role)}`,
    });
  }
  res.json({ message: `Role updated to ${roleDisplay(parsed.data.role)}.`, user: updated });
}

/**
 * PATCH /api/users/:id/status — admin only.
 * Cannot deactivate the last active admin.
 */
export async function changeUserStatus(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const parsed = activeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Body must be { "isActive": boolean }.' });
    return;
  }
  const target = await findUserById(id);
  if (!target) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  if (target.id === req.user!.sub) {
    res.status(400).json({ message: 'You cannot change your own status.' });
    return;
  }
  const updated = !parsed.data.isActive && target.role === 'admin'
    ? await runWithActiveAdminGuard(async (count, client) => {
        if (target.isActive && count <= 1) return null;
        return setUserActive(target.id, false, client);
      })
    : await setUserActive(target.id, parsed.data.isActive);
  if (!updated && !parsed.data.isActive && target.role === 'admin') {
    res.status(400).json({ message: 'Cannot deactivate the last active admin.' });
    return;
  }
  if (target.isActive !== parsed.data.isActive) {
    if (!parsed.data.isActive) await revokeAllUserTokens(target.id);
    await recordAuditLog({
      actorId: req.user!.sub,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'updated',
      entityType: 'user',
      entityId: target.id,
      summary: `${parsed.data.isActive ? 'Activated' : 'Deactivated'} user ${target.email}`,
    });
  }
  res.json({ message: parsed.data.isActive ? 'User activated.' : 'User deactivated.', user: updated });
}

/**
 * PATCH /api/users/:id/suspend — admin only.
 * Temporarily suspends a staff or school_user account (or lifts an active suspension).
 */
export async function changeUserSuspension(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;

  const parsed = suspendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: parsed.error.issues[0]?.message ?? 'Invalid suspension request.',
    });
    return;
  }

  const target = await findUserById(id);
  if (!target) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  if (target.id === req.user!.sub) {
    res.status(403).json({ message: 'You cannot suspend your own account.' });
    return;
  }
  if (!parsed.data.suspended) {
    const wasSuspended = isUserSuspended(target);
    const updated = await setUserSuspension(target.id, null, null);
    if (wasSuspended) {
      await createSuspensionLiftedNotification({
        userId: target.id,
        audience: target.role === 'school_user' ? 'user' : 'admin',
      });
      await recordAuditLog({
        actorId: req.user!.sub,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'updated',
        entityType: 'user',
        entityId: target.id,
        summary: `Lifted suspension for ${roleDisplay(target.role).toLowerCase()} ${target.email}`,
      });
    }
    res.json({ message: 'Suspension lifted.', user: updated });
    return;
  }

  if (target.role === 'admin') {
    res.status(403).json({ message: 'Admin accounts cannot be suspended.' });
    return;
  }

  let until: Date;
  if (parsed.data.suspendedUntil) {
    until = new Date(parsed.data.suspendedUntil);
  } else if (parsed.data.durationDays) {
    until = new Date(Date.now() + parsed.data.durationDays * 24 * 60 * 60 * 1000);
  } else {
    res.status(400).json({
      message: 'Provide either durationDays or suspendedUntil.',
    });
    return;
  }

  if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) {
    res.status(400).json({ message: 'Suspension expiry must be in the future.' });
    return;
  }

  const reason = parsed.data.reason.trim();
  const updated = await setUserSuspension(target.id, until, reason);
  await revokeAllUserTokens(target.id);

  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'updated',
    entityType: 'user',
    entityId: target.id,
    summary: `Suspended ${roleDisplay(target.role).toLowerCase()} ${target.email} until ${until.toISOString()} (${reason})`,
  });

  res.json({ message: 'User suspended.', user: updated });
}

/**
 * DELETE /api/users/:id — admin only (anyone except self/last admin).
 */
export async function removeUser(req: Request, res: Response): Promise<void> {
  const id = getId(req);
  if (invalidId(res, id)) return;
  const target = await findUserById(id);
  if (!target) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  if (target.id === req.user!.sub) {
    res.status(400).json({ message: 'You cannot delete your own account.' });
    return;
  }
  if (target.role === 'admin') {
    const deleted = await runWithActiveAdminGuard(async (count, client) => {
      if (target.isActive && count <= 1) return false;
      return deleteUser(target.id, client);
    });
    if (!deleted) {
      res.status(400).json({ message: 'Cannot delete the last active admin.' });
      return;
    }
  } else {
    await deleteUser(target.id);
  }
  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'deleted',
    entityType: 'user',
    entityId: target.id,
    summary: `Deleted user ${target.email}`,
  });
  res.json({ message: 'User deleted.' });
}

const KNOWN_SCHOOL_ID_HEADERS = new Set([
  'school_id',
  'schoolid',
  'id_number',
  'idnumber',
  'student_id',
  'studentid',
  'id',
]);

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseSchoolIdsFromCsv(csvText: string): Set<string> {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return new Set();

  const firstRow = parseCsvRow(lines[0]);
  const normalizedHeaders = firstRow.map((cell) =>
    cell.toLowerCase().replace(/[\s-]+/g, '_'),
  );

  let columnIndex = normalizedHeaders.findIndex((header) =>
    KNOWN_SCHOOL_ID_HEADERS.has(header),
  );
  const emailColumnIndex = normalizedHeaders.findIndex(
    (header) => header === 'email' || header === 'email_address',
  );
  let startRow = 0;

  if (columnIndex !== -1) {
    startRow = 1;
  } else {
    columnIndex = 0;
    const firstCell = firstRow[0] ?? '';
    // If the first row contains no digits and there are subsequent rows, treat it as a header row.
    if (lines.length > 1 && firstCell.length > 0 && !/\d/.test(firstCell)) {
      startRow = 1;
    }
  }

  const ids = new Set<string>();
  const validSchoolIdPattern = /^[A-Za-z0-9-]+$/;
  for (let i = startRow; i < lines.length; i += 1) {
    const cells = parseCsvRow(lines[i]);
    const raw = (cells[columnIndex] ?? '').trim();
    if (raw && validSchoolIdPattern.test(raw)) {
      const normalized = normalizeSchoolId(raw);
      if (normalized) {
        ids.add(normalized);
        continue;
      }
    }
    if (emailColumnIndex !== -1) {
      const emailCell = (cells[emailColumnIndex] ?? '').trim();
      const localPart = emailCell.split('@')[0] || '';
      const digits = localPart.replace(/\D/g, '');
      const normalizedFromEmail = normalizeSchoolId(digits);
      if (normalizedFromEmail) {
        ids.add(normalizedFromEmail);
      }
    }
  }

  return ids;
}

/**
 * POST /api/users/sync-school-ids — admin only.
 * Uploads a CSV of active School IDs and deactivates any currently active
 * school_user account whose School ID is not included in the file.
 */
export async function syncSchoolIdsCsv(req: Request, res: Response): Promise<void> {
  const file = req.file;
  if (!file || !file.buffer) {
    res.status(400).json({ message: 'Please upload a CSV file containing School IDs.' });
    return;
  }

  if (file.buffer.includes(0)) {
    res.status(400).json({ message: 'The uploaded file appears to be binary, not a valid CSV.' });
    return;
  }

  const csvText = file.buffer.toString('utf8');
  const allowedIds = parseSchoolIdsFromCsv(csvText);

  if (allowedIds.size === 0) {
    res.status(400).json({
      message: 'The uploaded CSV file does not contain any valid School IDs.',
    });
    return;
  }

  const result = await deactivateUnlistedSchoolUsers(allowedIds);

  await recordAuditLog({
    actorId: req.user!.sub,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'updated',
    entityType: 'user',
    entityId: req.user!.sub,
    summary: `Uploaded School IDs CSV (${allowedIds.size} IDs): deactivated ${result.deactivatedCount} school user ${result.deactivatedCount === 1 ? 'account' : 'accounts'}`,
  });

  const message =
    result.deactivatedCount === 0
      ? `Synced ${allowedIds.size} School IDs. All active school user accounts were included.`
      : `Synced ${allowedIds.size} School IDs. Deactivated ${result.deactivatedCount} school user ${result.deactivatedCount === 1 ? 'account' : 'accounts'} not in the CSV.`;

  res.json({
    message,
    csvSchoolIdCount: allowedIds.size,
    deactivatedCount: result.deactivatedCount,
    keptActiveCount: result.keptActiveCount,
  });
}
