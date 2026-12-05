import type { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';

/** General API protection for all /api/* traffic (auth endpoints use their own dedicated limiters). */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 2000 : 10000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req: Request) =>
    // Auth endpoints manage their own dedicated limiters.
    req.baseUrl === '/api' && req.path.startsWith('/auth'),
  message: { message: 'Too many requests, please try again later.' },
});

/**
 * Brute-force protection for login/register/refresh/verify-password.
 * Only failed attempts count (skipSuccessfulRequests), so normal dev isn't locked out.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: 'Too many auth attempts, please try again later.' },
});

/** Non-skipping limiter for account registration so successful OTP dispatches cannot be flooded. */
export const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 15 : 500,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many registration attempts from this IP. Please try again later.' },
});

/** Dedicated upload limiter to prevent memory/CPU/Google Drive quota abuse. */
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many image uploads. Please try again later.' },
});

export const resendOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many OTP resend requests from this IP. Please try again later.' },
});
