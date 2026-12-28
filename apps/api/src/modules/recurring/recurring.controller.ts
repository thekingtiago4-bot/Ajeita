import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { createRecurringPlanSchema, occurrenceSchema } from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { RecurringService } from './recurring.service.js';

const listQuery = z.object({ as: z.enum(['client', 'pro']).default('client') });

/** Recurring plans (PRODUCT §14, DEC-036). Ownership is checked in the service (404 for strangers). */
@Controller('recurring-plans')
export class RecurringController {
  constructor(private readonly plans: RecurringService) {}

  @Post()
  create(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(createRecurringPlanSchema)) body: z.output<typeof createRecurringPlanSchema>,
  ) {
    return this.plans.create(u.id, body);
  }

  @Get()
  list(@CurrentUser() u: AuthUser, @Query(new ZodPipe(listQuery)) q: z.output<typeof listQuery>) {
    return this.plans.list(u.id, q.as);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.plans.get(u.id, id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.plans.pause(u.id, id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.plans.resume(u.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.plans.cancel(u.id, id);
  }

  @Post(':id/skip')
  @HttpCode(200)
  skip(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(occurrenceSchema)) body: z.output<typeof occurrenceSchema>,
  ) {
    return this.plans.skip(u.id, id, body.start);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(occurrenceSchema)) body: z.output<typeof occurrenceSchema>,
  ) {
    return this.plans.decline(u.id, id, body.start);
  }

  @Post(':id/end')
  @HttpCode(200)
  end(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.plans.end(u.id, id);
  }
}
