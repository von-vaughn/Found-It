import { Router } from 'express';
import {
  checkEmail,
  forgotPassword,
  login,
  logout,
  markTutorialSeen,
  me,
  refresh,
  register,
  resendOtp,
  resetPassword,
  verifyAdminPassword,
  verifyEmail,
} from '../controllers/auth.controller';
import { authenticate } from '../middleware/authenticate';
import { requireStaff } from '../middleware/authorize';
import {
  authLimiter,
  checkEmailLimiter,
  registerLimiter,
  resendOtpLimiter,
} from '../middleware/rate-limit';
import { csrfProtection } from '../middleware/csrf';

const router = Router();

// Public (brute-force & CSRF protected)
router.post('/check-email', checkEmailLimiter, csrfProtection, checkEmail);
router.post('/register', registerLimiter, authLimiter, csrfProtection, register);
router.post('/verify-email', authLimiter, csrfProtection, verifyEmail);
router.post('/resend-otp', authLimiter, resendOtpLimiter, csrfProtection, resendOtp);
router.post('/forgot-password', authLimiter, resendOtpLimiter, csrfProtection, forgotPassword);
router.post('/reset-password', authLimiter, csrfProtection, resetPassword);
router.post('/login', authLimiter, csrfProtection, login);
router.post('/refresh', authLimiter, csrfProtection, refresh);
router.post('/logout', csrfProtection, logout);

// Authenticated
router.get('/me', authenticate, me);
router.patch('/tutorial-seen', authenticate, markTutorialSeen);
router.post('/verify-password', authenticate, requireStaff, authLimiter, verifyAdminPassword);

export default router;
