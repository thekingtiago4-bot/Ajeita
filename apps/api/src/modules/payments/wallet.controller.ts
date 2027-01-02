import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { payoutAccountSchema, payoutRequestSchema, saveCardSchema } from '@ajeita/shared';
import { type z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser, RequireReauth } from '../auth/decorators.js';
import { CardsService } from './cards.service.js';
import { PayoutsService } from './payouts.service.js';

/** The caller's own money: saved cards (client) and earnings/payouts (professional). DEC-039. */
@Controller()
export class WalletController {
  constructor(
    private readonly cards: CardsService,
    private readonly payouts: PayoutsService,
  ) {}

  @Get('me/cards')
  listCards(@CurrentUser() user: AuthUser) {
    return this.cards.list(user.id);
  }

  /** Adding a card outside a payment needs a fresh OTP (SECURITY.md). */
  @RequireReauth()
  @Post('me/cards')
  saveCard(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(saveCardSchema)) body: z.output<typeof saveCardSchema>,
  ) {
    return this.cards.save(user.id, body);
  }

  @Delete('me/cards/:id')
  @HttpCode(204)
  async removeCard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.cards.remove(user.id, id);
  }

  @Get('pro/earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.payouts.earnings(user.id);
  }

  @RequireReauth()
  @Put('pro/payout-account')
  setAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(payoutAccountSchema)) body: z.output<typeof payoutAccountSchema>,
  ) {
    return this.payouts.setAccount(user.id, body);
  }

  @RequireReauth()
  @Post('pro/payouts')
  @HttpCode(201)
  requestPayout(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(payoutRequestSchema)) body: z.output<typeof payoutRequestSchema>,
  ) {
    return this.payouts.requestPayout(user.id, body.amountCents);
  }
}
