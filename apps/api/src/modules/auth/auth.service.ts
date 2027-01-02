import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AuthTokens,
  maskPhoneForLog,
  REAUTH_TTL_SEC,
  type ReauthTokenDto,
  type Role,
} from '@ajeita/shared';
import { type AuthUser } from './decorators.js';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/app-error.js';
import {
  generateOpaqueToken,
  generateOtpCode,
  hmac,
  safeEqualHex,
  sha256,
} from '../../common/crypto.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms.provider.js';
import { TokenService } from './token.service.js';

/** Current legal document versions; bump to require re-acceptance. */
export const TERMS_VERSION = '2026-11-30';
export const PRIVACY_VERSION = '2026-11-30';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface VerifyOtpCommand {
  phone: string;
  code: string;
  name?: string;
  acceptTerms?: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('AuthService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private otpHash(phone: string, code: string): string {
    return hmac(this.env.OTP_PEPPER, `${phone}:${code}`);
  }

  private ipHash(ip?: string): string | null {
    return ip ? hmac(this.env.OTP_PEPPER, `ip:${ip}`) : null;
  }

  /** Issues an OTP. Always answers the same way whether or not the account exists. */
  async requestOtp(
    phone: string,
    meta: ClientMeta = {},
    purpose: 'LOGIN' | 'REAUTH' = 'LOGIN',
  ): Promise<{ expiresInSec: number; resendInSec: number }> {
    const now = Date.now();
    const code = generateOtpCode();
    // Serialize requests per phone so concurrent calls cannot bypass cooldown/window limits.
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'otp:' + phone}))`;
      const windowStart = new Date(now - this.env.OTP_WINDOW_SEC * 1000);
      const recent = await tx.otpChallenge.findMany({
        where: { phone, createdAt: { gte: windowStart } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const last = recent[0];
      if (last) {
        const elapsed = (now - last.createdAt.getTime()) / 1000;
        if (elapsed < this.env.OTP_RESEND_COOLDOWN_SEC) {
          const wait = Math.ceil(this.env.OTP_RESEND_COOLDOWN_SEC - elapsed);
          throw new AppError(
            'AUTH_OTP_COOLDOWN',
            `Aguarde ${wait}s para pedir um novo código.`,
            HttpStatus.TOO_MANY_REQUESTS,
            {
              retryAfterSec: wait,
            },
          );
        }
      }
      if (recent.length >= this.env.OTP_MAX_PER_WINDOW) {
        throw new AppError(
          'AUTH_OTP_RATE_LIMITED',
          'Você pediu muitos códigos. Tente novamente em alguns minutos.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      // Only the newest code (of this purpose) is valid. Cooldown/limits count every purpose.
      await tx.otpChallenge.updateMany({
        where: { phone, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.otpChallenge.create({
        data: {
          phone,
          codeHash: this.otpHash(phone, code),
          purpose,
          ipHash: this.ipHash(meta.ip),
          expiresAt: new Date(now + this.env.OTP_TTL_SEC * 1000),
        },
      });
    });
    await this.sms.sendOtp(phone, code);
    this.logger.log(`OTP issued for ${maskPhoneForLog(phone)}`);
    return { expiresInSec: this.env.OTP_TTL_SEC, resendInSec: this.env.OTP_RESEND_COOLDOWN_SEC };
  }

  async verifyOtp(
    cmd: VerifyOtpCommand,
    meta: ClientMeta = {},
  ): Promise<AuthTokens & { isNewUser: boolean }> {
    const db = this.prisma.db;
    // Reserve an attempt atomically BEFORE comparing, so parallel guesses cannot exceed the limit.
    const reserved = await db.$queryRaw<Array<{ id: string; code_hash: string; attempts: number }>>`
      UPDATE otp_challenges SET attempts = attempts + 1
      WHERE id = (
        SELECT id FROM otp_challenges
        WHERE phone = ${cmd.phone} AND purpose = 'LOGIN' AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1
      ) AND attempts < ${this.env.OTP_MAX_ATTEMPTS}
      RETURNING id, code_hash, attempts`;
    const challenge = reserved[0];
    if (!challenge) {
      // Same answer for "expired", "locked" and "never requested": avoids leaking login state.
      throw new AppError(
        'AUTH_OTP_EXPIRED',
        'Código expirado ou bloqueado. Peça um novo código.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (!safeEqualHex(challenge.code_hash, this.otpHash(cmd.phone, cmd.code))) {
      throw new AppError(
        'AUTH_INVALID_OTP',
        'Código incorreto. Confira e tente de novo.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const existing = await db.user.findUnique({ where: { phone: cmd.phone } });
    if (existing && (existing.status !== 'ACTIVE' || existing.deletedAt)) {
      throw new AppError(
        'AUTH_ACCOUNT_BLOCKED',
        'Esta conta está suspensa. Fale com o suporte.',
        HttpStatus.FORBIDDEN,
      );
    }
    // New accounts need a name and terms acceptance. The code is NOT consumed, so the app can resubmit it.
    if (!existing && (!cmd.name || cmd.acceptTerms !== true)) {
      await db.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { decrement: 1 } },
      });
      throw new AppError(
        'AUTH_PROFILE_REQUIRED',
        'Informe seu nome e aceite os Termos de Uso para criar a conta.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    // Consume atomically: protects against concurrent double-use of the same code.
    const consumed = await db.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new AppError(
        'AUTH_OTP_EXPIRED',
        'Código expirado. Peça um novo código.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user =
      existing ??
      (await db.user.create({
        data: {
          phone: cmd.phone,
          name: cmd.name ?? null,
          phoneVerifiedAt: new Date(),
          consents: {
            create: [
              { document: 'TERMS', version: TERMS_VERSION },
              { document: 'PRIVACY', version: PRIVACY_VERSION },
            ],
          },
        },
      }));
    if (existing && !existing.phoneVerifiedAt) {
      await db.user.update({ where: { id: existing.id }, data: { phoneVerifiedAt: new Date() } });
    }

    const tokens = await this.createSession(user.id, user.roles, meta, randomUUID());
    return { ...tokens, isNewUser: !existing };
  }

  /** Sends a step-up code to the account's own phone (never to a number from the request). */
  async requestReauth(user: AuthUser, meta: ClientMeta = {}) {
    const u = await this.prisma.db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { phone: true },
    });
    return this.requestOtp(u.phone, meta, 'REAUTH');
  }

  /**
   * Checks a step-up code (same attempt limits as login) and returns a 5-minute proof. A wrong code
   * is 422, not 401: the caller is logged in, and 401 would make the app refresh its session.
   */
  async verifyReauth(user: AuthUser, code: string): Promise<ReauthTokenDto> {
    const db = this.prisma.db;
    const { phone } = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { phone: true },
    });
    const reserved = await db.$queryRaw<Array<{ id: string; code_hash: string }>>`
      UPDATE otp_challenges SET attempts = attempts + 1
      WHERE id = (
        SELECT id FROM otp_challenges
        WHERE phone = ${phone} AND purpose = 'REAUTH' AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1
      ) AND attempts < ${this.env.OTP_MAX_ATTEMPTS}
      RETURNING id, code_hash`;
    const challenge = reserved[0];
    if (!challenge)
      throw new AppError(
        'AUTH_OTP_EXPIRED',
        'Código expirado ou bloqueado. Peça um novo código.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    if (!safeEqualHex(challenge.code_hash, this.otpHash(phone, code)))
      throw new AppError(
        'AUTH_INVALID_OTP',
        'Código incorreto. Confira e tente de novo.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    const consumed = await db.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new AppError(
        'AUTH_OTP_EXPIRED',
        'Código expirado. Peça um novo código.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    return { reauthToken: this.tokens.signReauth(user), expiresInSec: REAUTH_TTL_SEC };
  }

  private async createSession(
    userId: string,
    roles: Role[],
    meta: ClientMeta,
    family: string,
  ): Promise<AuthTokens> {
    const refreshToken = generateOpaqueToken();
    const session = await this.prisma.db.session.create({
      data: {
        userId,
        family,
        tokenHash: sha256(refreshToken),
        userAgent: meta.userAgent?.slice(0, 200) ?? null,
        ipHash: this.ipHash(meta.ip),
        expiresAt: new Date(Date.now() + this.env.REFRESH_TTL_DAYS * 86_400_000),
      },
    });
    return {
      accessToken: this.tokens.signAccess({ id: userId, roles, sessionId: session.id }),
      refreshToken,
      accessTokenExpiresIn: this.env.JWT_ACCESS_TTL_SEC,
    };
  }

  /** Rotates the refresh token. Reuse of a rotated token revokes the whole family. */
  async refresh(refreshToken: string, meta: ClientMeta = {}): Promise<AuthTokens> {
    const db = this.prisma.db;
    const session = await db.session.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: { select: { roles: true, status: true, deletedAt: true } } },
    });
    const invalid = () =>
      new AppError(
        'AUTH_REFRESH_INVALID',
        'Sessão expirada. Entre novamente.',
        HttpStatus.UNAUTHORIZED,
      );
    if (!session) throw invalid();

    if (session.revokedAt) {
      await this.revokeFamily(session.family);
      this.logger.warn(`Refresh token reuse detected; family ${session.family} revoked`);
      throw new AppError(
        'AUTH_REFRESH_REUSED',
        'Sessão encerrada por segurança. Entre novamente.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (session.expiresAt <= new Date()) throw invalid();
    if (session.user.status !== 'ACTIVE' || session.user.deletedAt) {
      await this.revokeFamily(session.family);
      throw new AppError(
        'AUTH_ACCOUNT_BLOCKED',
        'Esta conta está suspensa. Fale com o suporte.',
        HttpStatus.FORBIDDEN,
      );
    }

    const next = generateOpaqueToken();
    const rotated = await db
      .$transaction(async (tx) => {
        const created = await tx.session.create({
          data: {
            userId: session.userId,
            family: session.family,
            tokenHash: sha256(next),
            userAgent: meta.userAgent?.slice(0, 200) ?? session.userAgent,
            ipHash: this.ipHash(meta.ip) ?? session.ipHash,
            // Absolute lifetime: rotation never extends the family past login + REFRESH_TTL_DAYS.
            expiresAt: session.expiresAt,
          },
        });
        const res = await tx.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: new Date(), replacedById: created.id },
        });
        if (res.count !== 1) throw new Error('CONCURRENT_ROTATION');
        return created;
      })
      .catch(async (e: unknown) => {
        if (e instanceof Error && e.message === 'CONCURRENT_ROTATION') {
          await this.revokeFamily(session.family);
          throw new AppError(
            'AUTH_REFRESH_REUSED',
            'Sessão encerrada por segurança. Entre novamente.',
            HttpStatus.UNAUTHORIZED,
          );
        }
        throw e;
      });

    return {
      accessToken: this.tokens.signAccess({
        id: session.userId,
        roles: session.user.roles,
        sessionId: rotated.id,
      }),
      refreshToken: next,
      accessTokenExpiresIn: this.env.JWT_ACCESS_TTL_SEC,
    };
  }

  async logout(sessionId: string, userId: string): Promise<void> {
    const session = await this.prisma.db.session.findFirst({ where: { id: sessionId, userId } });
    if (session) await this.revokeFamily(session.family);
  }

  private async revokeFamily(family: string): Promise<void> {
    await this.prisma.db.session.updateMany({
      where: { family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
