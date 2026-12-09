import type { JwtPayload } from '../types/roles';
import type { SafeUser } from '../repositories/user.repository';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
      jwtPayload?: JwtPayload;
      authUser?: SafeUser;
    }
  }
}

export {};
