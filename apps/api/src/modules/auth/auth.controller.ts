import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { refreshSchema, requestOtpSchema, verifyOtpSchema } from '@ajeita/shared';
import { type Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { AuthService, type ClientMeta } from './auth.service.js';
import { type AuthUser, CurrentUser, Public } from './decorators.js';

const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('otp/request')
  @HttpCode(202)
  requestOtp(
    @Body(new ZodPipe(requestOtpSchema)) body: z.output<typeof requestOtpSchema>,
    @Req() req: Request,
  ) {
    return this.auth.requestOtp(body.phone, meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(
    @Body(new ZodPipe(verifyOtpSchema)) body: z.output<typeof verifyOtpSchema>,
    @Req() req: Request,
  ) {
    return this.auth.verifyOtp(body, meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Body(new ZodPipe(refreshSchema)) body: z.output<typeof refreshSchema>,
    @Req() req: Request,
  ) {
    return this.auth.refresh(body.refreshToken, meta(req));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser): Promise<void> {
    await this.auth.logout(user.sessionId, user.id);
  }
}
