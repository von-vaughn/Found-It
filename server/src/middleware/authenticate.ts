import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import {
  findAuthUserById,
  formatSuspensionMessage,
  isUserSuspended,
} from '../repositories/user.repository';

/**
 * Verifies the Bearer access token and attaches the payload to req.user.
 * Also rejects revoked sessions, deactivated accounts, and suspended accounts.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Missing or malformed Authorization header. Use Bearer <token>.' });
    return;
  }
  const token = header.slice(7);
  let payload: ReturnType<typeof verifyAccessToken>;
  if (req.jwtPayload) {
    payload = req.jwtPayload;
  } else {
    try {
      payload = verifyAccessToken(token);
      req.jwtPayload = payload;
    } catch {
      res.status(401).json({ message: 'Invalid or expired access token.' });
      return;
    }
  }

  const authUser = await findAuthUserById(payload.sub);
  if (!authUser) {
    res.status(401).json({ message: 'User no longer exists.' });
    return;
  }
  const { tokenVersion: _tv, ...user } = authUser;
  if (!user.isActive) {
    res.status(403).json({ message: 'Account is deactivated. Contact an administrator.' });
    return;
  }
  if (isUserSuspended(user)) {
    res.status(403).json({ message: formatSuspensionMessage(user) });
    return;
  }
  if (!user.isVerified) {
    res.status(403).json({ message: 'Email not verified. Enter the 6-digit code sent to your inbox.' });
    return;
  }
  const tokenVersion = payload.tv ?? 0;
  if (tokenVersion !== authUser.tokenVersion) {
    res.status(401).json({ message: 'Session has been revoked. Please sign in again.' });
    return;
  }
  req.user = { ...payload, role: user.role }; // always use fresh role from DB
  req.authUser = user;
  next();
}

/**
 * Like `authenticate`, but does NOT reject unauthenticated requests.
 * If a valid Bearer token is present, req.user is populated as usual;
 * otherwise req.user stays undefined and the request proceeds as a guest.
 */
export async function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = header.slice(7);
  try {
    const payload = req.jwtPayload ?? verifyAccessToken(token);
    req.jwtPayload = payload;
    const authUser = await findAuthUserById(payload.sub);
    const tokenVersion = payload.tv ?? 0;
    if (
      authUser &&
      tokenVersion === authUser.tokenVersion &&
      authUser.isActive &&
      authUser.isVerified &&
      !isUserSuspended(authUser)
    ) {
      const { tokenVersion: _tv, ...user } = authUser;
      req.user = { ...payload, role: user.role };
      req.authUser = user;
    }
  } catch {
    // Invalid token — proceed as guest
  }
  next();
}
