import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REAUTH_HEADER, type Role } from '@ajeita/shared';
import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type AuthenticatedRequest,
  type AuthUser,
  IS_PUBLIC,
  REAUTH,
  ROLES,
} from './decorators.js';
import { TokenService } from './token.service.js';

/**
 * Global guard: authenticates every route unless @Public(), then enforces @Roles().
 * Role-protected routes re-validate session, account status and roles against the database,
 * so revoked sessions and demoted admins lose access immediately (DEC-011).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const claims = token ? this.tokens.verifyAccess(token) : null;
    if (!claims) throw new AppError('AUTH_REQUIRED', 'Faça login para continuar.', 401);

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    const reauth = this.reflector.getAllAndOverride<boolean>(REAUTH, targets);
    const user = required?.length || reauth ? await this.liveUser(claims) : claims;
    req.user = user;

    if (required?.length && !required.some((r) => user.roles.includes(r))) {
      throw new AppError('FORBIDDEN', 'Você não tem permissão para esta ação.', 403);
    }
    if (reauth) {
      const proof = req.headers[REAUTH_HEADER];
      if (typeof proof !== 'string' || !this.tokens.verifyReauth(proof, user))
        throw new AppError(
          'AUTH_REAUTH_REQUIRED',
          'Por segurança, confirme com o código que enviamos por SMS.',
          403,
        );
    }
    return true;
  }

  private async liveUser(claims: AuthUser): Promise<AuthUser> {
    const db = this.prisma.db;
    const session = await db.session.findUnique({
      where: { id: claims.sessionId },
      select: {
        userId: true,
        family: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: { roles: true, status: true, deletedAt: true } },
      },
    });
    const denied = () => new AppError('AUTH_REQUIRED', 'Faça login para continuar.', 401);
    if (!session || session.userId !== claims.id || session.expiresAt <= new Date()) throw denied();
    // The access token may predate a normal refresh rotation (its session row is then revoked but the
    // family lives on). Logout / reuse detection revoke the whole family, which is what we check here.
    if (session.revokedAt) {
      const live = await db.session.count({ where: { family: session.family, revokedAt: null } });
      if (live === 0) throw denied();
    }
    if (session.user.status !== 'ACTIVE' || session.user.deletedAt) {
      throw new AppError(
        'AUTH_ACCOUNT_BLOCKED',
        'Esta conta está suspensa. Fale com o suporte.',
        403,
      );
    }
    return { ...claims, roles: session.user.roles };
  }
}
