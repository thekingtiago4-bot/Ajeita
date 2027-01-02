import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { type Role } from '@ajeita/shared';
import { type Request } from 'express';

export const IS_PUBLIC = 'isPublic';
/** Opt-out of authentication. Every route is private by default (CLAUDE.md §6). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
/** Require at least one of the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const REAUTH = 'reauth';
/** The route needs a fresh OTP check (x-reauth-token), on top of the login (DEC-039). */
export const RequireReauth = () => SetMetadata(REAUTH, true);

export interface AuthUser {
  id: string;
  roles: Role[];
  sessionId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) throw new Error('CurrentUser used on a public route');
    return req.user;
  },
);
