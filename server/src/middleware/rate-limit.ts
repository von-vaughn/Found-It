import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { verifyAccessToken } from '../utils/jwt';

/**
 * Keys authenticated API traffic by verified user ID so students sharing a
 * campus Wi-Fi NAT IP do not exhaust each other's rate-limit quota. Falls back
 * to client IP for unauthenticated or invalid-token requests.
 */
export function keyByUserOrIp(req: Request): string {
  if (req.jwtPayload?.sub) {
    return `user:${req.jwtPayload.sub}`;
  }
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const token = header.slice(7);
    try {
      const payload = verifyAccessToken(token);
      if (payload.sub) {
        req.jwtPayload = payload;
        return `user:${payload.sub}`;
      }
    } catch {
      // Invalid or expired token — fall back to IP-based limiting.
    }
  }
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

/**
 * Keys auth rate limits by IP + normalized email when an email is in the body,
 * so students sharing a campus Wi-Fi NAT IP do not lock each other out while
 * still throttling targeted brute-force or OTP flooding against any account.
 */
function keyByIpAndEmail(req: Request): string {
  const ipKey = ipKeyGenerator(req.ip ?? '');
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return rawEmail ? `${ipKey}:${rawEmail}` : ipKey;
}

/** General API protection for all /api/* traffic (auth endpoints use their own dedicated limiters). */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 2000 : 10000,
  keyGenerator: keyByUserOrIp,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req: Request) =>
    // Auth endpoints manage their own dedicated limiters.
    req.baseUrl === '/api' && req.path.startsWith('/auth'),
  message: { message: 'Too many requests, please try again later.' },
});

/**
 * Dedicated limiter for email availability checks to prevent rapid account enumeration
 * while allowing normal sign-up retries on shared campus networks.
 */
export const checkEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 200 : 500,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many email checks. Please wait a few minutes and try again.' },
});

/**
 * Brute-force protection for login/register/refresh/verify-password.
 * Only failed attempts count (skipSuccessfulRequests), so normal dev isn't locked out.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: keyByIpAndEmail,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: 'Too many auth attempts, please try again later.' },
});

/** Non-skipping limiter for account registration so successful OTP dispatches cannot be flooded. */
export const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 15 : 500,
  keyGenerator: keyByIpAndEmail,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many registration attempts. Please try again later.' },
});

/** Dedicated upload limiter to prevent memory/CPU/Google Drive quota abuse. */
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 1000,
  keyGenerator: keyByUserOrIp,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many image uploads. Please try again later.' },
});

export const resendOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: keyByIpAndEmail,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many OTP resend requests. Please try again later.' },
});
