import crypto from 'crypto';
import type { PoolClient } from 'pg';
import { pool } from '../config/db';
import type { SafeUser } from '../types/roles';
import { CUMULATIVE_MAX_ATTEMPTS, OTP_MAX_ATTEMPTS, hashOtp } from './email-otp.repository';
import { findUserById, normalizeSchoolId } from './user.repository';

const SEND_COOLDOWN_MS = 60 * 1000;
const SEND_HOURLY_LIMIT = 5;
/** Unverified sign-ups older than this are purged. */
const PENDING_TTL_HOURS = 24;

interface PendingRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  school_id: string;
  password_hash: string;
  token_hash: string;
  otp_hash: string;
  otp_expires_at: Date;
  otp_attempts: number;
  failed_attempts: number;
  locked_until: Date | null;
  last_sent_at: Date;
  send_window_started_at: Date;
  send_count_window: number;
}

/** Random secret returned only to the browser that submitted the sign-up. */
function generateRegistrationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeCompareHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

/** OTP hash is bound to the pending row id so codes from other rows/purposes never match. */
export function hashPendingOtp(pendingId: string, otp: string): string {
  return hashOtp(`pending:${pendingId}`, otp, 'verify_email');
}

async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function purgeExpired(client: PoolClient): Promise<void> {
  await client.query(
    `DELETE FROM pending_registration
     WHERE created_at < NOW() - ($1 || ' hours')::interval`,
    [String(PENDING_TTL_HOURS)],
  );
}

export async function purgeExpiredPendingRegistrations(): Promise<number> {
  const { rowCount } = await pool.query(
    `DELETE FROM pending_registration
     WHERE created_at < NOW() - ($1 || ' hours')::interval`,
    [String(PENDING_TTL_HOURS)],
  );
  return rowCount ?? 0;
}

async function lockPendingByEmail(
  client: PoolClient,
  email: string,
): Promise<PendingRow | undefined> {
  const { rows } = await client.query<PendingRow>(
    `SELECT * FROM pending_registration WHERE LOWER(email) = $1 FOR UPDATE`,
    [email.trim().toLowerCase()],
  );
  return rows[0];
}

/** Returns whether another code may be emailed now, and the updated window counters. */
function sendWindow(row: PendingRow | undefined): {
  allowed: boolean;
  windowStartedAt: Date;
  count: number;
} {
  const now = Date.now();
  if (!row) return { allowed: true, windowStartedAt: new Date(now), count: 1 };
  if (now - new Date(row.last_sent_at).getTime() < SEND_COOLDOWN_MS) {
    return { allowed: false, windowStartedAt: row.send_window_started_at, count: row.send_count_window };
  }
  if (now - new Date(row.send_window_started_at).getTime() > 60 * 60 * 1000) {
    return { allowed: true, windowStartedAt: new Date(now), count: 1 };
  }
  if (row.send_count_window >= SEND_HOURLY_LIMIT) {
    return { allowed: false, windowStartedAt: row.send_window_started_at, count: row.send_count_window };
  }
  return { allowed: true, windowStartedAt: row.send_window_started_at, count: row.send_count_window + 1 };
}

export type UpsertPendingResult =
  | { ok: true; registrationToken: string; pendingId: string }
  | { ok: false; reason: 'cooldown' | 'locked' };

/**
 * Creates or replaces the staged sign-up for an email and stores a fresh OTP.
 * Re-registering the same unverified email overwrites the previous details and
 * invalidates the previous registration token, so whoever owns the inbox can
 * always reclaim an address that someone else tried to sign up with.
 */
export async function upsertPendingRegistration(input: {
  email: string;
  firstName: string;
  lastName: string;
  schoolId: string;
  passwordHash: string;
  otp: string;
  otpExpiresAt: Date;
}): Promise<UpsertPendingResult> {
  const email = input.email.trim().toLowerCase();
  return withTransaction(async (client) => {
    await purgeExpired(client);
    const existing = await lockPendingByEmail(client, email);

    if (existing?.locked_until && new Date(existing.locked_until).getTime() > Date.now()) {
      return { ok: false, reason: 'locked' };
    }
    const window = sendWindow(existing);
    if (!window.allowed) return { ok: false, reason: 'cooldown' };

    const registrationToken = generateRegistrationToken();
    const tokenHash = hashToken(registrationToken);

    if (existing) {
      await client.query(
        `UPDATE pending_registration
         SET first_name = $2, last_name = $3, school_id = $4, password_hash = $5,
             token_hash = $6, otp_hash = $7, otp_expires_at = $8, otp_attempts = 0,
             last_sent_at = NOW(), send_window_started_at = $9, send_count_window = $10,
             created_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [
          existing.id,
          input.firstName,
          input.lastName,
          input.schoolId,
          input.passwordHash,
          tokenHash,
          hashPendingOtp(existing.id, input.otp),
          input.otpExpiresAt,
          window.windowStartedAt,
          window.count,
        ],
      );
      return { ok: true, registrationToken, pendingId: existing.id };
    }

    const id = crypto.randomUUID();
    try {
      await client.query(
        `INSERT INTO pending_registration (
           id, email, first_name, last_name, school_id, password_hash,
           token_hash, otp_hash, otp_expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          email,
          input.firstName,
          input.lastName,
          input.schoolId,
          input.passwordHash,
          tokenHash,
          hashPendingOtp(id, input.otp),
          input.otpExpiresAt,
        ],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        return { ok: false, reason: 'cooldown' };
      }
      throw err;
    }
    return { ok: true, registrationToken, pendingId: id };
  });
}

/**
 * Issues a new OTP for a staged sign-up. Silently does nothing when the token
 * does not match or limits apply, so callers can always return a generic body.
 */
export async function refreshPendingOtp(input: {
  email: string;
  registrationToken: string;
  otp: string;
  otpExpiresAt: Date;
}): Promise<{ sent: boolean; firstName?: string }> {
  return withTransaction(async (client) => {
    const row = await lockPendingByEmail(client, input.email);
    if (!row || !safeCompareHex(hashToken(input.registrationToken), row.token_hash)) {
      return { sent: false };
    }
    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      return { sent: false };
    }
    const window = sendWindow(row);
    if (!window.allowed) return { sent: false };

    await client.query(
      `UPDATE pending_registration
       SET otp_hash = $2, otp_expires_at = $3, otp_attempts = 0,
           last_sent_at = NOW(), send_window_started_at = $4, send_count_window = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [row.id, hashPendingOtp(row.id, input.otp), input.otpExpiresAt, window.windowStartedAt, window.count],
    );
    return { sent: true, firstName: row.first_name };
  });
}

export type CompletePendingResult =
  | { ok: true; user: SafeUser }
  | { ok: false; reason: 'invalid' | 'expired' | 'locked' | 'exists' | 'school_id_exists' };

/**
 * Verifies the OTP for a staged sign-up and, on success, creates the verified
 * school_user account and removes the pending row in one transaction.
 */
export async function completePendingRegistration(input: {
  email: string;
  registrationToken: string;
  otp: string;
}): Promise<CompletePendingResult> {
  const result = await withTransaction<
    { ok: true; userId: string } | { ok: false; reason: 'invalid' | 'expired' | 'locked' | 'exists' | 'school_id_exists' }
  >(async (client) => {
    const row = await lockPendingByEmail(client, input.email);
    if (!row || !safeCompareHex(hashToken(input.registrationToken), row.token_hash)) {
      return { ok: false, reason: 'invalid' };
    }
    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      return { ok: false, reason: 'locked' };
    }
    if (new Date(row.otp_expires_at).getTime() <= Date.now() || row.otp_attempts >= OTP_MAX_ATTEMPTS) {
      return { ok: false, reason: 'expired' };
    }

    if (!safeCompareHex(hashPendingOtp(row.id, input.otp), row.otp_hash)) {
      const failed = row.failed_attempts + 1;
      const locked = failed >= CUMULATIVE_MAX_ATTEMPTS;
      await client.query(
        `UPDATE pending_registration
         SET otp_attempts = otp_attempts + 1,
             failed_attempts = $2,
             locked_until = CASE WHEN $3 THEN NOW() + INTERVAL '1 hour' ELSE locked_until END,
             updated_at = NOW()
         WHERE id = $1`,
        [row.id, locked ? 0 : failed, locked],
      );
      if (locked) return { ok: false, reason: 'locked' };
      return { ok: false, reason: row.otp_attempts + 1 >= OTP_MAX_ATTEMPTS ? 'expired' : 'invalid' };
    }

    // Inbox ownership is now proven. A verified account wins; a legacy
    // unverified row (from before staged sign-ups) is replaced.
    const { rows: existingUsers } = await client.query<{ id: string; is_verified: boolean }>(
      `SELECT id, is_verified FROM "user" WHERE LOWER(email) = $1 FOR UPDATE`,
      [row.email.toLowerCase()],
    );
    if (existingUsers[0]?.is_verified) {
      await client.query(`DELETE FROM pending_registration WHERE id = $1`, [row.id]);
      return { ok: false, reason: 'exists' };
    }

    const normalizedSchoolId = normalizeSchoolId(row.school_id);
    if (normalizedSchoolId) {
      const { rows: duplicateSchoolId } = await client.query<{ id: string }>(
        `SELECT id FROM "user"
         WHERE is_verified = TRUE
           AND school_id IS NOT NULL
           AND REGEXP_REPLACE(LOWER(TRIM(school_id)), '[\\s-]+', '', 'g') = $1
         LIMIT 1
         FOR UPDATE`,
        [normalizedSchoolId],
      );
      if (duplicateSchoolId[0]) {
        await client.query(`DELETE FROM pending_registration WHERE id = $1`, [row.id]);
        return { ok: false, reason: 'school_id_exists' };
      }
    }

    if (existingUsers[0]) {
      await client.query(`DELETE FROM "user" WHERE id = $1`, [existingUsers[0].id]);
    }

    const { rows: inserted } = await client.query<{ id: string }>(
      `INSERT INTO "user" (first_name, last_name, email, school_id, password_hash, role, is_student, is_admin, is_verified)
       VALUES ($1, $2, $3, $4, $5, 'school_user', TRUE, FALSE, TRUE)
       RETURNING id`,
      [row.first_name, row.last_name, row.email.toLowerCase(), row.school_id, row.password_hash],
    );
    await client.query(`DELETE FROM pending_registration WHERE id = $1`, [row.id]);
    return { ok: true, userId: inserted[0].id };
  });

  if (!result.ok) return result;
  const user = await findUserById(result.userId);
  if (!user) return { ok: false, reason: 'invalid' };
  return { ok: true, user };
}
