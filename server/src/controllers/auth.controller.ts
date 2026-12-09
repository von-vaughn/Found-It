import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import type { SafeUser } from '../types/roles';
import {
  findAuthUserById,
  findUserByEmail,
  findUserById,
  findUserWithHashByEmail,
  findVerifiedUserBySchoolId,
  formatSuspensionMessage,
  getUserTokenVersion,
  incrementUserTokenVersion,
  isUserSuspended,
  markUserTutorialSeen,
  setUserVerified,
  updateUserName,
  updateUserPassword,
} from '../repositories/user.repository';
import { recordAuditLog } from '../repositories/audit-log.repository';
import {
  completePendingRegistration,
  refreshPendingOtp,
  upsertPendingRegistration,
} from '../repositories/pending-registration.repository';
import {
  findRefreshTokenRecord,
  revokeAllUserTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  storeRefreshToken,
} from '../repositories/refresh-token.repository';
import {
  checkOtp,
  checkResendEligibility,
  generateOtp,
  otpExpiryDate,
  storeOtp,
  type OtpPurpose,
} from '../repositories/email-otp.repository';
import { comparePassword, dummyComparePassword, hashPassword } from '../utils/password';
import { refreshExpiryDate, signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../utils/jwt';
import { sendOtpEmail, sendPasswordResetOtpEmail } from '../utils/mailer';

function isStrictSchoolEmail(email: string): boolean {
  const parts = email.trim().toLowerCase().split('@');
  return parts.length === 2 && parts[1] === 'wmsu.edu.ph';
}

// first_name/last_name are VARCHAR(50) in the schema; reject before Postgres does.
const NAME_PART_MAX = 50;
const EMAIL_MAX = 255;
const GENERIC_OTP_RESPONSE = { message: 'If this email is eligible, a verification code was sent.' };
const GENERIC_RESET_RESPONSE = {
  message: 'If an eligible account exists for this email, a password reset code has been sent.',
};
const GENERIC_OTP_ERROR = 'Invalid code or code expired.';

function nameFitsColumns(name: string): boolean {
  const [firstName, ...rest] = name.trim().split(/\s+/);
  const lastName = rest.join(' ') || firstName;
  return firstName.length <= NAME_PART_MAX && lastName.length <= NAME_PART_MAX;
}

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password cannot exceed 72 bytes')
  .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
    message: 'Password cannot exceed 72 bytes',
  });

const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100)
      .refine(nameFitsColumns, {
        message: `Each part of your name must be at most ${NAME_PART_MAX} characters`,
      })
      .optional(),
    firstName: z
      .string()
      .trim()
      .min(1, 'First name is required')
      .max(NAME_PART_MAX, `First name must be at most ${NAME_PART_MAX} characters`)
      .optional(),
    middleInitial: z
      .string()
      .trim()
      .max(1, 'Middle initial must be a single letter')
      .regex(/^[A-Za-z]?$/, 'Middle initial must be a letter')
      .optional(),
    lastName: z
      .string()
      .trim()
      .min(1, 'Last name is required')
      .max(NAME_PART_MAX, `Last name must be at most ${NAME_PART_MAX} characters`)
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid email address')
      .max(EMAIL_MAX, 'Email address is too long')
      .refine(isStrictSchoolEmail, { message: 'Registration is restricted to @wmsu.edu.ph school emails' }),
    schoolId: z
      .string()
      .trim()
      .min(3, 'School ID must be at least 3 characters')
      .max(30, 'School ID must be at most 30 characters')
      .regex(/^[A-Za-z0-9-]+$/, 'School ID may only contain letters, numbers, and hyphens'),
    password: passwordSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasStructured = Boolean(data.firstName && data.lastName);
    if (!hasStructured && !data.name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['firstName'],
        message: 'First name and last name are required',
      });
      return;
    }
    if (hasStructured && data.firstName && data.middleInitial) {
      const combined = `${data.firstName} ${data.middleInitial.toUpperCase()}.`;
      if (combined.length > NAME_PART_MAX) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['firstName'],
          message: `First name with middle initial must be at most ${NAME_PART_MAX} characters`,
        });
      }
    }
  });

const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    password: z.string().min(1, 'Password is required').max(72, 'Password cannot exceed 72 bytes'),
  })
  .strict();

const registrationTokenSchema = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{64}$/i, 'Invalid registration session')
  .optional();

const verifyEmailSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
    registrationToken: registrationTokenSchema,
  })
  .strict();

const resendOtpSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    registrationToken: registrationTokenSchema,
  })
  .strict();

const forgotPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid email address')
      .max(EMAIL_MAX, 'Email address is too long'),
  })
  .strict();

const resetPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
    newPassword: passwordSchema,
  })
  .strict();

const checkEmailSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid email address')
      .max(EMAIL_MAX, 'Email address is too long')
      .refine(isStrictSchoolEmail, { message: 'Registration is restricted to @wmsu.edu.ph school emails' }),
  })
  .strict();

function zodError(res: Response, error: z.ZodError): Response {
  return res.status(400).json({
    message: 'Validation failed',
    errors: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  });
}

const BASE_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/auth',
  // Note: domain is intentionally left UNSET so the cookie is host-only.
};

function setRefreshTokenCookie(res: Response, token: string, expiresAt?: Date): void {
  const targetExpiry = expiresAt ?? refreshExpiryDate();
  const maxAge = Math.max(0, targetExpiry.getTime() - Date.now());
  res.cookie('refreshToken', token, { ...BASE_COOKIE_OPTIONS, maxAge });
}

function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie('refreshToken', BASE_COOKIE_OPTIONS);
}

/** Fire-and-forget OTP dispatch: a mail failure is logged, never an unhandled rejection. */
function dispatchOtpEmail(
  email: string,
  otp: string,
  name: string,
  purpose: OtpPurpose = 'verify_email',
): void {
  const send = purpose === 'reset_password' ? sendPasswordResetOtpEmail : sendOtpEmail;
  void send(email, otp, name).catch((err) => {
    console.error('Failed to send OTP email:', err);
  });
}

/**
 * POST /api/auth/check-email — public.
 * Checks whether an email is already registered within the system.
 */
export async function checkEmail(req: Request, res: Response): Promise<void> {
  const parsed = checkEmailSchema.safeParse({ email: req.body?.email });
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const { email } = parsed.data;
  const existing = await findUserByEmail(email);
  // Unverified legacy rows do not hold the address; the inbox owner can still sign up.
  if (existing?.isVerified) {
    res.status(409).json({
      available: false,
      message: 'An account with this email already exists.',
    });
    return;
  }
  res.status(200).json({
    available: true,
    message: 'Email is available.',
  });
}

/**
 * POST /api/auth/register — public.
 * Stages a school user sign-up in pending_registration and emails an OTP. No
 * row is written to "user" until the OTP proves ownership of the inbox, and
 * re-registering an unverified email replaces the earlier attempt.
 */
export async function register(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const { name, firstName: structuredFirst, middleInitial, lastName: structuredLast, email, schoolId, password } = parsed.data;

  const [existing, existingSchoolId] = await Promise.all([
    findUserByEmail(email),
    findVerifiedUserBySchoolId(schoolId),
  ]);
  if (existing?.isVerified) {
    res.status(409).json({ message: 'An account with this email already exists.' });
    return;
  }
  if (existingSchoolId) {
    res.status(409).json({ message: 'An account with this School ID already exists.' });
    return;
  }

  let firstName: string;
  let lastName: string;
  if (structuredFirst && structuredLast) {
    firstName = middleInitial
      ? `${structuredFirst} ${middleInitial.toUpperCase()}.`
      : structuredFirst;
    lastName = structuredLast;
  } else {
    const [firstNameRaw, ...restRaw] = (name ?? '').trim().split(/\s+/);
    firstName = firstNameRaw;
    lastName = restRaw.join(' ') || firstName;
  }

  const otp = generateOtp();
  const staged = await upsertPendingRegistration({
    email,
    firstName,
    lastName,
    schoolId,
    passwordHash: await hashPassword(password),
    otp,
    otpExpiresAt: otpExpiryDate(),
  });

  if (!staged.ok) {
    res.status(429).json({
      message:
        staged.reason === 'locked'
          ? 'Too many failed attempts for this email. Try again in an hour.'
          : 'A verification code was just sent to this email. Please wait a minute and try again.',
    });
    return;
  }

  void dispatchOtpEmail(email, otp, structuredFirst ?? firstName);

  res.status(200).json({ ...GENERIC_OTP_RESPONSE, registrationToken: staged.registrationToken });
}

async function issueSession(res: Response, user: SafeUser, message: string): Promise<void> {
  const tokenVersion = await getUserTokenVersion(user.id);
  const accessToken = signAccessToken({ ...user, tokenVersion });
  const refreshToken = signRefreshToken(user);
  const expiresAt = refreshExpiryDate();
  await storeRefreshToken(user.id, refreshToken, expiresAt);
  setRefreshTokenCookie(res, refreshToken, expiresAt);
  res.json({ message, user, accessToken });
}

/** POST /api/auth/verify-email — public. Verifies OTP and issues host-only cookie. */
export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const parsed = verifyEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  // Staged sign-up: the account is created only now, after the OTP matches.
  if (parsed.data.registrationToken) {
    const completed = await completePendingRegistration({
      email: parsed.data.email,
      registrationToken: parsed.data.registrationToken,
      otp: parsed.data.otp,
    });
    if (!completed.ok) {
      if (completed.reason === 'locked') {
        res.status(429).json({ message: 'Verification locked due to too many failed attempts. Try again in an hour.' });
        return;
      }
      if (completed.reason === 'exists') {
        res.status(409).json({ message: 'An account with this email already exists. Please sign in.' });
        return;
      }
      if (completed.reason === 'school_id_exists') {
        res.status(409).json({ message: 'An account with this School ID already exists.' });
        return;
      }
      res.status(400).json({ message: GENERIC_OTP_ERROR });
      return;
    }
    await issueSession(res, completed.user, 'Email verified successfully.');
    return;
  }

  // Legacy path for unverified accounts created before staged sign-ups.
  const user = await findUserByEmail(parsed.data.email);
  // Unknown, already-verified, inactive/suspended, and bad-code cases are indistinguishable on purpose:
  // this endpoint is public, so any status difference enumerates the account list.
  if (!user || user.isVerified || !user.isActive || isUserSuspended(user)) {
    res.status(400).json({ message: GENERIC_OTP_ERROR });
    return;
  }

  const check = await checkOtp(user.id, parsed.data.otp);
  if (!check.ok) {
    if (check.reason === 'locked') {
      res.status(429).json({ message: 'Verification locked due to too many failed attempts. Try again in an hour.' });
      return;
    }
    res.status(400).json({ message: GENERIC_OTP_ERROR });
    return;
  }

  const verified = await setUserVerified(user.id);
  if (!verified) {
    res.status(500).json({ message: 'Failed to complete verification.' });
    return;
  }

  await issueSession(res, verified, 'Email verified successfully.');
}

/** POST /api/auth/resend-otp — public. Rate-limited and cooldown protected. */
export async function resendOtp(req: Request, res: Response): Promise<void> {
  const parsed = resendOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  // Always the same 200 body: a 429 here would tell an attacker that the address
  // exists and is unverified. Cooldowns are enforced by silently not sending.
  if (parsed.data.registrationToken) {
    const otp = generateOtp();
    const refreshed = await refreshPendingOtp({
      email: parsed.data.email,
      registrationToken: parsed.data.registrationToken,
      otp,
      otpExpiresAt: otpExpiryDate(),
    });
    if (refreshed.sent) {
      void dispatchOtpEmail(parsed.data.email, otp, refreshed.firstName ?? '');
    }
    res.status(200).json(GENERIC_OTP_RESPONSE);
    return;
  }

  const user = await findUserByEmail(parsed.data.email);
  if (user && !user.isVerified && user.isActive && !isUserSuspended(user)) {
    const eligibility = await checkResendEligibility(user.id);
    if (eligibility.allowed) {
      const otp = generateOtp();
      await storeOtp(user.id, otp, otpExpiryDate());
      void dispatchOtpEmail(user.email, otp, user.name);
    }
  }

  res.status(200).json(GENERIC_OTP_RESPONSE);
}

/** POST /api/auth/forgot-password — public. Sends a rate-limited reset OTP without enumerating emails. */
export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  const user = await findUserByEmail(parsed.data.email);
  if (user && user.isActive && user.isVerified && !isUserSuspended(user)) {
    const eligibility = await checkResendEligibility(user.id);
    if (eligibility.allowed) {
      const otp = generateOtp();
      await storeOtp(user.id, otp, otpExpiryDate(), 'reset_password');
      void dispatchOtpEmail(user.email, otp, user.name, 'reset_password');
    }
  }

  res.status(200).json(GENERIC_RESET_RESPONSE);
}

/** POST /api/auth/reset-password — public. Verifies reset OTP, updates password, and revokes sessions. */
export async function resetPassword(req: Request, res: Response): Promise<void> {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }

  const user = await findUserByEmail(parsed.data.email);
  if (!user || !user.isActive || !user.isVerified || isUserSuspended(user)) {
    res.status(400).json({ message: GENERIC_OTP_ERROR });
    return;
  }

  const check = await checkOtp(user.id, parsed.data.otp, 'reset_password');
  if (!check.ok) {
    if (check.reason === 'locked') {
      res.status(429).json({ message: 'Too many failed attempts. Try again in an hour.' });
      return;
    }
    res.status(400).json({ message: GENERIC_OTP_ERROR });
    return;
  }

  await updateUserPassword(user.id, await hashPassword(parsed.data.newPassword));
  await revokeAllUserTokens(user.id);
  clearRefreshTokenCookie(res);

  await recordAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'updated',
    entityType: 'user',
    entityId: user.id,
    summary: `Reset password via OTP for ${user.email}`,
  });

  res.json({ message: 'Password reset successfully. Please sign in with your new password.' });
}

/** POST /api/auth/login — public. Progressive throttling and timing-safe dummy comparisons. */
export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const { email, password } = parsed.data;

  const user = await findUserWithHashByEmail(email);

  if (!user) {
    await dummyComparePassword(password);
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  const passwordOk = await comparePassword(password, user.passwordHash);
  if (!passwordOk) {
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ message: 'Account is deactivated. Contact an administrator.' });
    return;
  }
  if (isUserSuspended(user)) {
    res.status(403).json({ message: formatSuspensionMessage(user) });
    return;
  }

  // Reveal unverified status ONLY after credentials pass
  if (!user.isVerified) {
    // Automatically trigger a rate-limited OTP dispatch so a fresh code is sent
    const eligibility = await checkResendEligibility(user.id);
    if (eligibility.allowed) {
      const otp = generateOtp();
      await storeOtp(user.id, otp, otpExpiryDate());
      void dispatchOtpEmail(user.email, otp, user.name);
      res.status(403).json({ message: 'Email not verified. Enter the 6-digit code sent to your inbox.' });
      return;
    }
    res.status(403).json({
      message: 'Email not verified. Enter your recent 6-digit code, or wait before requesting a new one.',
    });
    return;
  }

  const { passwordHash: _omit, ...safe } = user;
  await recordAuditLog({
    actorId: safe.id,
    actorEmail: safe.email,
    actorRole: safe.role,
    action: 'viewed',
    entityType: 'user',
    entityId: safe.id,
    summary: `Signed in as ${safe.role} (${safe.email})`,
  });
  await issueSession(res, safe, 'Logged in successfully.');
}

/** POST /api/auth/refresh — Cookie-only with Web Locks / 25s rotation grace window */
export async function refresh(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.refreshToken;
  if (!token) {
    res.status(401).json({ message: 'Refresh token cookie missing.' });
    return;
  }

  let payload: ReturnType<typeof verifyRefreshToken>;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'Invalid or expired refresh token.' });
    return;
  }

  const record = await findRefreshTokenRecord(token);

  if (!record) {
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'Invalid refresh token.' });
    return;
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'Invalid or expired refresh token.' });
    return;
  }

  if (record.revoked) {
    // Grace window check: if rotated within 25 seconds, allow concurrent tab without penalizing
    if (
      record.revokedReason === 'rotated' &&
      record.revokedAt &&
      Date.now() - record.revokedAt.getTime() < 25000
    ) {
      const authUser = await findAuthUserById(record.userId);
      if (!authUser || !authUser.isVerified) {
        clearRefreshTokenCookie(res);
        res.status(401).json({ message: 'User session is not valid.' });
        return;
      }
      const { tokenVersion, ...user } = authUser;
      if (!user.isActive) {
        clearRefreshTokenCookie(res);
        res.status(403).json({ message: 'Account is deactivated. Contact an administrator.' });
        return;
      }
      if (isUserSuspended(user)) {
        clearRefreshTokenCookie(res);
        res.status(403).json({ message: formatSuspensionMessage(user) });
        return;
      }
      const accessToken = signAccessToken({ ...user, tokenVersion });
      res.json({ user, accessToken });
      return;
    }

    // Replay outside grace window triggers token theft revocation
    if (record.revokedReason === 'rotated') {
      await revokeAllUserTokens(record.userId);
      clearRefreshTokenCookie(res);
      res.status(401).json({ message: 'Session invalidated due to concurrent reuse. Please sign in again.' });
      return;
    }

    // Single device logout
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'Session logged out.' });
    return;
  }

  const authUser = await findAuthUserById(payload.sub);
  if (!authUser || !authUser.isVerified) {
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'User session is not valid.' });
    return;
  }
  const { tokenVersion, ...user } = authUser;
  if (!user.isActive) {
    clearRefreshTokenCookie(res);
    res.status(403).json({ message: 'Account is deactivated. Contact an administrator.' });
    return;
  }
  if (isUserSuspended(user)) {
    clearRefreshTokenCookie(res);
    res.status(403).json({ message: formatSuspensionMessage(user) });
    return;
  }

  // Atomic rotation: if a concurrent request already rotated/revoked this token, re-evaluate
  const newRefreshToken = signRefreshToken(user);
  const newExpiresAt = refreshExpiryDate();
  const rotated = await rotateRefreshToken(token, newRefreshToken, user.id, newExpiresAt);
  if (!rotated) {
    const latest = await findRefreshTokenRecord(token);
    if (
      latest?.revoked &&
      latest.revokedReason === 'rotated' &&
      latest.revokedAt &&
      Date.now() - latest.revokedAt.getTime() < 25000
    ) {
      const accessToken = signAccessToken({ ...user, tokenVersion });
      res.json({ user, accessToken });
      return;
    }
    clearRefreshTokenCookie(res);
    res.status(401).json({ message: 'Session logged out.' });
    return;
  }

  setRefreshTokenCookie(res, newRefreshToken, newExpiresAt);
  const accessToken = signAccessToken({ ...user, tokenVersion });
  res.json({ user, accessToken });
}

/** POST /api/auth/logout — Revokes refresh token cookie and bumps token_version to invalidate access tokens. */
export async function logout(req: Request, res: Response): Promise<void> {
  let userId: string | null = null;
  const token = req.cookies?.refreshToken;
  if (token) {
    userId = await revokeRefreshToken(token, 'logout');
    if (!userId) {
      try {
        userId = verifyRefreshToken(token).sub;
      } catch {
        // Invalid/expired refresh cookie — fall back to Bearer header below if present
      }
    }
  }
  if (!userId) {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        userId = verifyAccessToken(header.slice(7)).sub;
      } catch {
        // Invalid/expired access token — still clear cookie
      }
    }
  }
  if (userId) {
    await incrementUserTokenVersion(userId);
  }
  clearRefreshTokenCookie(res);
  res.json({ message: 'Logged out.' });
}

/** GET /api/auth/me — authenticated */
export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: 'Not authenticated.' });
    return;
  }
  const user = req.authUser ?? (await findUserById(req.user.sub));
  if (!user) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  res.json({ user });
}

/** PATCH /api/auth/tutorial-seen — marks the guided tour as completed for the user */
export async function markTutorialSeen(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: 'Not authenticated.' });
    return;
  }
  await markUserTutorialSeen(req.user.sub);
  res.json({ hasSeenTutorial: true });
}

const verifyPasswordSchema = z.object({
  password: z.string().min(1, 'Password is required.').max(72),
});

const updateProfileSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(1, 'First name is required.')
      .max(NAME_PART_MAX, `First name must be at most ${NAME_PART_MAX} characters.`),
    middleInitial: z
      .string()
      .trim()
      .max(1, 'Middle initial must be a single letter.')
      .regex(/^[A-Za-z]?$/, 'Middle initial must be a letter.')
      .optional(),
    lastName: z
      .string()
      .trim()
      .min(1, 'Last name is required.')
      .max(NAME_PART_MAX, `Last name must be at most ${NAME_PART_MAX} characters.`),
  })
  .strict()
  .superRefine((data, ctx) => {
    const combinedFirst = data.middleInitial
      ? `${data.firstName} ${data.middleInitial.toUpperCase()}.`
      : data.firstName;
    if (combinedFirst.length > NAME_PART_MAX) {
      ctx.addIssue({
        code: 'custom',
        path: ['firstName'],
        message: `First name with middle initial must be at most ${NAME_PART_MAX} characters.`,
      });
    }
  });

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Current password is required.')
      .max(72, 'Password cannot exceed 72 bytes.'),
    newPassword: passwordSchema,
  })
  .strict();

/** PATCH /api/auth/profile — authenticated. Updates only the signed-in user's name. */
export async function updateProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: 'Not authenticated.' });
    return;
  }
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const combinedFirstName = parsed.data.middleInitial
    ? `${parsed.data.firstName} ${parsed.data.middleInitial.toUpperCase()}.`
    : parsed.data.firstName;
  const updated = await updateUserName(req.user.sub, combinedFirstName, parsed.data.lastName);
  if (!updated) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  await recordAuditLog({
    actorId: updated.id,
    actorEmail: updated.email,
    actorRole: updated.role,
    action: 'updated',
    entityType: 'user',
    entityId: updated.id,
    summary: `Updated own profile name to "${updated.name}"`,
  });
  res.json({ message: 'Profile updated.', user: updated });
}

/** PATCH /api/auth/password — authenticated. Verifies current password, updates hash, revokes other sessions, and refreshes current session. */
export async function changePassword(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: 'Not authenticated.' });
    return;
  }
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const userWithHash = await findUserWithHashByEmail(req.user.email);
  if (!userWithHash || userWithHash.id !== req.user.sub) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }
  const currentOk = await comparePassword(parsed.data.currentPassword, userWithHash.passwordHash);
  if (!currentOk) {
    res.status(403).json({ message: 'Current password is incorrect.' });
    return;
  }
  if (parsed.data.newPassword === parsed.data.currentPassword) {
    res.status(400).json({ message: 'New password must be different from your current password.' });
    return;
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await updateUserPassword(userWithHash.id, newHash);
  await revokeAllUserTokens(userWithHash.id);

  const { passwordHash: _passwordHash, ...safeUser } = userWithHash;
  await recordAuditLog({
    actorId: safeUser.id,
    actorEmail: safeUser.email,
    actorRole: safeUser.role,
    action: 'updated',
    entityType: 'user',
    entityId: safeUser.id,
    summary: `Changed own account password (${safeUser.email})`,
  });

  await issueSession(res, safeUser, 'Password updated.');
}

/** POST /api/auth/verify-password — authenticated admin password confirmation. */
export async function verifyAdminPassword(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: 'Not authenticated.' });
    return;
  }
  const parsed = verifyPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    zodError(res, parsed.error);
    return;
  }
  const user = await findUserWithHashByEmail(req.user.email);
  if (!user || !user.isActive) {
    res.status(401).json({ message: 'User not found.' });
    return;
  }
  const ok = await comparePassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    res.status(403).json({ message: 'Incorrect password.' });
    return;
  }
  await recordAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'viewed',
    entityType: 'user',
    entityId: user.id,
    summary: `Verified password for privileged action (${user.email})`,
  });
  res.json({ verified: true });
}
