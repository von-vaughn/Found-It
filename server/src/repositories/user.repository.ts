import type { PoolClient } from 'pg';
import { pool } from '../config/db';
import type { Role, SafeUser } from '../types/roles';

interface SafeUserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  school_id: string | null;
  role: Role;
  is_active: boolean;
  is_verified: boolean;
  suspended_until: Date | null;
  suspension_reason: string | null;
  has_seen_tutorial: boolean;
  created_at: Date;
  updated_at: Date;
}

interface UserListRow extends SafeUserRow {
  report_count: number;
}

interface UserWithHashRow extends SafeUserRow {
  password_hash: string;
}

export interface UserWithHash extends SafeUser {
  passwordHash: string;
}

const SAFE_USER_COLUMNS = `
  id, first_name, last_name, email, school_id, role, is_active, is_verified,
  suspended_until, suspension_reason, has_seen_tutorial, created_at, updated_at
`;

function toSafeUser(row: SafeUserRow): SafeUser {
  const suspendedUntilIso = row.suspended_until
    ? new Date(row.suspended_until).toISOString()
    : null;
  const isCurrentlySuspended =
    suspendedUntilIso !== null && new Date(suspendedUntilIso).getTime() > Date.now();
  const resolvedSchoolId =
    row.school_id?.trim() ||
    (row.role === 'school_user' ? extractIdNumberFromEmail(row.email) : null);
  return {
    id: row.id,
    name: `${row.first_name} ${row.last_name}`.trim(),
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    ...(resolvedSchoolId ? { schoolId: resolvedSchoolId } : {}),
    role: row.role,
    isActive: row.is_active,
    isVerified: row.is_verified,
    suspendedUntil: isCurrentlySuspended ? suspendedUntilIso : null,
    suspensionReason: isCurrentlySuspended ? row.suspension_reason : null,
    hasSeenTutorial: row.has_seen_tutorial,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function isUserSuspended(
  user: Pick<SafeUser, 'suspendedUntil'>,
): boolean {
  return (
    Boolean(user.suspendedUntil) &&
    new Date(user.suspendedUntil!).getTime() > Date.now()
  );
}

export function formatSuspensionMessage(
  user: Pick<SafeUser, 'suspendedUntil' | 'suspensionReason'>,
): string {
  const untilLabel = user.suspendedUntil
    ? new Intl.DateTimeFormat('en-PH', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(user.suspendedUntil))
    : 'further notice';
  const reasonSuffix = user.suspensionReason?.trim()
    ? ` Reason: ${user.suspensionReason.trim()}`
    : '';
  return `Your account is suspended until ${untilLabel}.${reasonSuffix}`;
}

export async function findUserByEmail(email: string): Promise<SafeUser | null> {
  const normalized = email.trim().toLowerCase();
  const { rows } = await pool.query<SafeUserRow>(
    // LOWER(email) matches the case-insensitive unique index; input is normalized above
    `SELECT ${SAFE_USER_COLUMNS} FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
    [normalized],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function findVerifiedUserBySchoolId(schoolId: string): Promise<SafeUser | null> {
  const normalized = normalizeSchoolId(schoolId);
  if (!normalized) return null;
  const { rows } = await pool.query<SafeUserRow>(
    `SELECT ${SAFE_USER_COLUMNS}
     FROM "user"
     WHERE is_verified = TRUE
       AND school_id IS NOT NULL
       AND REGEXP_REPLACE(LOWER(TRIM(school_id)), '[\\s-]+', '', 'g') = $1
     LIMIT 1`,
    [normalized],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function findUserWithHashByEmail(email: string): Promise<UserWithHash | null> {
  const normalized = email.trim().toLowerCase();
  const { rows } = await pool.query<UserWithHashRow>(
    `SELECT ${SAFE_USER_COLUMNS}, password_hash FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
    [normalized],
  );
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    ...toSafeUser(row),
    passwordHash: row.password_hash,
  };
}

interface AuthUserRow extends SafeUserRow {
  token_version: number;
}

export interface AuthUser extends SafeUser {
  tokenVersion: number;
}

export async function findUserById(id: string): Promise<SafeUser | null> {
  const { rows } = await pool.query<SafeUserRow>(
    `SELECT ${SAFE_USER_COLUMNS} FROM "user" WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function findAuthUserById(id: string): Promise<AuthUser | null> {
  const { rows } = await pool.query<AuthUserRow>(
    `SELECT ${SAFE_USER_COLUMNS}, token_version FROM "user" WHERE id = $1 LIMIT 1`,
    [id],
  );
  if (!rows[0]) return null;
  return {
    ...toSafeUser(rows[0]),
    tokenVersion: rows[0].token_version,
  };
}

export async function getUserTokenVersion(id: string): Promise<number> {
  const { rows } = await pool.query<{ token_version: number }>(
    `SELECT token_version FROM "user" WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0]?.token_version ?? 0;
}

export async function incrementUserTokenVersion(id: string): Promise<void> {
  await pool.query(
    `UPDATE "user" SET token_version = token_version + 1 WHERE id = $1`,
    [id],
  );
}

export async function createUser(input: {
  firstName: string;
  lastName: string;
  email: string;
  schoolId?: string | null;
  passwordHash: string;
  role?: Role;
  isVerified?: boolean;
}): Promise<SafeUser> {
  const role = input.role ?? 'school_user';
  const isVerified = input.isVerified ?? false;
  const schoolId = input.schoolId?.trim() || null;
  const { rows } = await pool.query<SafeUserRow>(
    `INSERT INTO "user" (first_name, last_name, email, school_id, password_hash, role, is_student, is_admin, is_verified)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${SAFE_USER_COLUMNS}`,
    [
      input.firstName.trim(),
      input.lastName.trim(),
      input.email.trim().toLowerCase(),
      schoolId,
      input.passwordHash,
      role,
      role === 'school_user',
      role !== 'school_user',
      isVerified,
    ],
  );
  return toSafeUser(rows[0]);
}

export async function listUsersPage(
  filter?: { role?: Role; search?: string },
  pagination: { limit: number; offset: number } = { limit: 200, offset: 0 },
): Promise<{ users: Array<SafeUser & { reportCount: number }>; hasMore: boolean }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter?.role) {
    params.push(filter.role);
    conditions.push(`role = $${params.length}`);
  }
  if (filter?.search) {
    const escapedSearch = filter.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    params.push(`%${escapedSearch}%`);
    conditions.push(
      `(LOWER(first_name || ' ' || last_name) LIKE $${params.length} ESCAPE '\\' OR LOWER(email) LIKE $${params.length} ESCAPE '\\')`,
    );
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(pagination.limit + 1);
  const limitParam = `$${params.length}`;
  params.push(pagination.offset);
  const offsetParam = `$${params.length}`;
  const { rows } = await pool.query<UserListRow>(
    `SELECT ${SAFE_USER_COLUMNS},
       (SELECT COUNT(*)::int FROM report WHERE report.user_id = "user".id) AS report_count
     FROM "user" ${where} ORDER BY created_at DESC, id DESC LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params,
  );
  const hasMore = rows.length > pagination.limit;
  const pageRows = hasMore ? rows.slice(0, pagination.limit) : rows;
  return {
    users: pageRows.map((row) => ({
      ...toSafeUser(row),
      reportCount: row.report_count,
    })),
    hasMore,
  };
}

export async function updateUserName(
  id: string,
  firstName: string,
  lastName: string,
): Promise<SafeUser | null> {
  const { rows } = await pool.query<SafeUserRow>(
    `UPDATE "user"
     SET first_name = $2, last_name = $3, updated_at = NOW()
     WHERE id = $1
     RETURNING ${SAFE_USER_COLUMNS}`,
    [id, firstName, lastName],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function updateUserRole(
  id: string,
  role: Role,
  client?: PoolClient,
): Promise<SafeUser | null> {
  const runner = client ?? pool;
  const clearSuspension = role === 'admin' ? ', suspended_until = NULL, suspension_reason = NULL' : '';
  const { rows } = await runner.query<SafeUserRow>(
    `UPDATE "user"
     SET role = $2,
         is_student = $3,
         is_admin = $4${clearSuspension},
         updated_at = NOW()
     WHERE id = $1
     RETURNING ${SAFE_USER_COLUMNS}`,
    [id, role, role === 'school_user', role !== 'school_user'],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function setUserActive(
  id: string,
  isActive: boolean,
  client?: PoolClient,
): Promise<SafeUser | null> {
  const runner = client ?? pool;
  const { rows } = await runner.query<SafeUserRow>(
    `UPDATE "user" SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING ${SAFE_USER_COLUMNS}`,
    [id, isActive],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function setUserSuspension(
  id: string,
  suspendedUntil: Date | null,
  reason: string | null,
): Promise<SafeUser | null> {
  const { rows } = await pool.query<SafeUserRow>(
    `UPDATE "user"
     SET suspended_until = $2,
         suspension_reason = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING ${SAFE_USER_COLUMNS}`,
    [id, suspendedUntil, reason],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function updateUserPassword(id: string, passwordHash: string): Promise<void> {
  await pool.query(
    `UPDATE "user"
     SET password_hash = $2, updated_at = NOW()
     WHERE id = $1`,
    [id, passwordHash],
  );
}

export async function setUserVerified(id: string): Promise<SafeUser | null> {
  const { rows } = await pool.query<SafeUserRow>(
    `UPDATE "user"
     SET is_verified = TRUE, verification_failed_attempts = 0, verification_locked_until = NULL, updated_at = NOW()
     WHERE id = $1
     RETURNING ${SAFE_USER_COLUMNS}`,
    [id],
  );
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export async function markUserTutorialSeen(id: string): Promise<void> {
  await pool.query(
    `UPDATE "user"
     SET has_seen_tutorial = TRUE, updated_at = NOW()
     WHERE id = $1`,
    [id],
  );
}

export async function deleteUser(id: string, client?: PoolClient): Promise<boolean> {
  const runner = client ?? pool;
  const { rowCount } = await runner.query(`DELETE FROM "user" WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}

/**
 * Serializes mutations that could remove/deactivate an active admin so
 * concurrent requests can never leave the system with zero active admins.
 */
export async function runWithActiveAdminGuard<T>(
  fn: (activeAdminCount: number, client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE role = 'admin' AND is_active = TRUE FOR UPDATE`,
    );
    const result = await fn(rows.length, client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function normalizeSchoolId(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase().replace(/[\s-]+/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

function extractIdNumberFromEmail(email?: string | null): string | null {
  if (!email) return null;
  const localPart = email.trim().split('@')[0] || '';
  const digits = localPart.replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}

export interface SyncSchoolIdsResult {
  deactivatedCount: number;
  keptActiveCount: number;
  totalActiveChecked: number;
}

/**
 * Deactivates active school_user accounts whose School ID is not included in
 * the provided normalized allow-list. Admin and staff accounts are untouched,
 * and already-deactivated accounts remain deactivated.
 */
export async function deactivateUnlistedSchoolUsers(
  allowedNormalizedSchoolIds: Set<string>,
): Promise<SyncSchoolIdsResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{
      id: string;
      email: string;
      school_id: string | null;
    }>(
      `SELECT id, email, school_id
       FROM "user"
       WHERE role = 'school_user' AND is_active = TRUE
       FOR UPDATE`,
    );

    const idsToDeactivate: string[] = [];
    for (const row of rows) {
      const resolved =
        normalizeSchoolId(row.school_id) ??
        normalizeSchoolId(extractIdNumberFromEmail(row.email));
      if (!resolved || !allowedNormalizedSchoolIds.has(resolved)) {
        idsToDeactivate.push(row.id);
      }
    }

    if (idsToDeactivate.length > 0) {
      await client.query(
        `UPDATE "user"
         SET is_active = FALSE, token_version = token_version + 1, updated_at = NOW()
         WHERE id = ANY($1::uuid[]) AND role = 'school_user' AND is_active = TRUE`,
        [idsToDeactivate],
      );
      await client.query(
        `UPDATE refresh_token
         SET revoked = TRUE, revoked_at = NOW(), revoked_reason = 'revoked_all'
         WHERE user_id = ANY($1::uuid[]) AND revoked = FALSE`,
        [idsToDeactivate],
      );
    }

    await client.query('COMMIT');
    return {
      deactivatedCount: idsToDeactivate.length,
      keptActiveCount: rows.length - idsToDeactivate.length,
      totalActiveChecked: rows.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
