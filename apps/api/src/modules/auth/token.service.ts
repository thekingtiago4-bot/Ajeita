import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ROLES as ALL_ROLES, REAUTH_TTL_SEC, type Role } from '@ajeita/shared';
import { ENV, type Env } from '../../config/env.js';
import { type AuthUser } from './decorators.js';

export const JWT_ISSUER = 'ajeita-api';
export const JWT_AUDIENCE = 'ajeita-app';
const REAUTH_AUDIENCE = 'ajeita-reauth';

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

  /** Short-lived proof of a fresh OTP, bound to the user and the login session. */
  signReauth(user: AuthUser): string {
    return this.jwt.sign(
      { sub: user.id, sid: user.sessionId },
      {
        secret: this.env.JWT_ACCESS_SECRET,
        expiresIn: REAUTH_TTL_SEC,
        algorithm: 'HS256',
        issuer: JWT_ISSUER,
        audience: REAUTH_AUDIENCE,
      },
    );
  }

  verifyReauth(token: string, user: AuthUser): boolean {
    try {
      const c = this.jwt.verify<{ sub: string; sid: string; exp?: number }>(token, {
        secret: this.env.JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: REAUTH_AUDIENCE,
      });
      return typeof c.exp === 'number' && c.sub === user.id && c.sid === user.sessionId;
    } catch {
      return false;
    }
  }
}
