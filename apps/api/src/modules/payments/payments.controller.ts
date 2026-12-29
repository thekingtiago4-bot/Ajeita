import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { type Request } from 'express';
import { AppError } from '../../common/app-error.js';
import { ENV, type Env } from '../../config/env.js';
import { type AuthUser, CurrentUser, Public } from '../auth/decorators.js';
import { PaymentsService } from './payments.service.js';

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Provider → us. Public by design; authenticity comes from the HMAC signature (DEC-038). */
  @Public()
  @Post('webhooks/payments/:provider')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ): Promise<{ received: true; duplicate: boolean }> {
    if (provider !== this.env.PAYMENT_PROVIDER || !req.rawBody)
      throw new AppError('NOT_FOUND', 'Não encontrado.', HttpStatus.NOT_FOUND);
    const fresh = await this.payments.handleWebhook(req.rawBody, headers);
    return { received: true, duplicate: !fresh };
  }

  /** Sandbox only: "pay" an open Pix from the app (there is no bank app in the test environment). */
  @Post('sandbox/payments/:id/pay-pix')
  @HttpCode(HttpStatus.OK)
  async simulatePix(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ ok: true }> {
    if (this.env.NODE_ENV === 'production' || !this.payments.sandbox)
      throw new AppError('NOT_FOUND', 'Não encontrado.', HttpStatus.NOT_FOUND);
    await this.payments.simulatePixPaid(user.id, id);
    return { ok: true };
  }
}
