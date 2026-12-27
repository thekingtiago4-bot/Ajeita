import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  answerPriceSchema,
  createUrgentSchema,
  finalPriceSchema,
  latLngSchema,
  presenceSchema,
  urgentQuoteSchema,
} from '@ajeita/shared';
import { type z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { DispatchService } from './dispatch.service.js';
import { UrgentJobService } from './urgent-job.service.js';

@Controller()
export class DispatchController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly job: UrgentJobService,
  ) {}

  // Urgent job after the accept (DEC-035)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Put('bookings/:id/location')
  @HttpCode(204)
  async location(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(latLngSchema)) body: z.output<typeof latLngSchema>,
  ): Promise<void> {
    await this.job.updateLocation(u.id, id, body);
  }

  @Get('bookings/:id/tracking')
  tracking(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.job.tracking(u.id, id);
  }

  @Post('bookings/:id/final-price')
  @HttpCode(200)
  finalPrice(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(finalPriceSchema)) body: z.output<typeof finalPriceSchema>,
  ) {
    return this.job.setFinalPrice(u.id, id, body);
  }

  @Post('bookings/:id/final-price/answer')
  @HttpCode(200)
  answerPrice(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(answerPriceSchema)) body: z.output<typeof answerPriceSchema>,
  ) {
    return this.job.answerPrice(u.id, id, body.approve);
  }

  // Client
  @Post('urgent/quote')
  @HttpCode(200)
  quote(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(urgentQuoteSchema)) body: z.output<typeof urgentQuoteSchema>,
  ) {
    return this.dispatch.quote(u.id, body);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('urgent')
  create(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(createUrgentSchema)) body: z.output<typeof createUrgentSchema>,
  ) {
    return this.dispatch.create(u.id, body);
  }

  @Get('urgent/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.dispatch.get(u.id, id);
  }

  @Post('urgent/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.dispatch.cancel(u.id, id);
  }

  // Professional
  @Get('pro/presence')
  presence(@CurrentUser() u: AuthUser) {
    return this.dispatch.presence(u.id);
  }

  @Put('pro/presence')
  setPresence(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(presenceSchema)) body: z.output<typeof presenceSchema>,
  ) {
    return this.dispatch.setPresence(u.id, body);
  }

  @Get('pro/dispatch/offers')
  offers(@CurrentUser() u: AuthUser) {
    return this.dispatch.offers(u.id);
  }

  @Post('pro/dispatch/offers/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.dispatch.accept(u.id, id);
  }

  @Post('pro/dispatch/offers/:id/decline')
  @HttpCode(204)
  async decline(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.dispatch.decline(u.id, id);
  }
}
