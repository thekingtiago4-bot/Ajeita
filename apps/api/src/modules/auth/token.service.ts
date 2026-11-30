import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ROLES as ALL_ROLES, type Role } from '@ajeita/shared';
import { ENV, type Env } from '../../config/env.js';
import { type AuthUser } from './decorators.js';

export const JWT_ISSUER = 'ajeita-api';
export const JWT_AUDIENCE = 'ajeita-app';

interface AccessClaims {
  sub: string;
  exp?: number;
  roles: Role[];
  sid: string;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  signAccess(user: AuthUser): string {
    const claims: AccessClaims = { sub: user.id, roles: user.roles, sid: user.sessionId };
    return this.jwt.sign(claims, {
      secret: this.env.JWT_ACCESS_SECRET,
      expiresIn: this.env.JWT_ACCESS_TTL_SEC,
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }

  /** Returns null for any invalid/expired token. */
  verifyAccess(token: string): AuthUser | null {
    try {
      const c = this.jwt.verify<AccessClaims>(token, {
        secret: this.env.JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
      if (typeof c.exp !== 'number') return null;
      if (typeof c.sub !== 'string' || typeof c.sid !== 'string' || !Array.isArray(c.roles))
        return null;
      const roles = c.roles.filter((r): r is Role => (ALL_ROLES as readonly string[]).includes(r));
      return { id: c.sub, roles, sessionId: c.sid };
    } catch {
      return null;
    }
  }
}
