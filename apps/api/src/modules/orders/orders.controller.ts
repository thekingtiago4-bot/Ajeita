import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  bookingStatusSchema,
  createPackageBookingSchema,
  createProposalSchema,
  createServiceRequestSchema,
  answerChangeOrderSchema,
  createChangeOrderSchema,
  disputeStageSchema,
  payBookingSchema,
  payStagesSchema,
} from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { BookingsService } from './bookings.service.js';
import { RequestsService } from './requests.service.js';
import { StagesService } from './stages.service.js';

const uuid = () => new ParseUUIDPipe();
const listQuery = z.object({ as: z.enum(['client', 'pro']).default('client') });

@Controller()
export class OrdersController {
  constructor(
    private readonly requests: RequestsService,
    private readonly bookings: BookingsService,
    private readonly stages: StagesService,
  ) {}

  // Client — requests
  @Post('requests')
  createRequest(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(createServiceRequestSchema))
    body: z.output<typeof createServiceRequestSchema>,
  ) {
    return this.requests.create(u.id, body);
  }

  @Get('requests')
  myRequests(@CurrentUser() u: AuthUser) {
    return this.requests.listMine(u.id);
  }

  @Get('requests/:id')
  request(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.requests.getForClient(u.id, id);
  }

  @Post('requests/:id/cancel')
  @HttpCode(200)
  cancelRequest(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.requests.cancel(u.id, id);
  }

  @Post('proposals/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.requests.acceptProposal(u.id, id);
  }

  // Professional — opportunities & proposals
  @Get('pro/opportunities')
  opportunities(@CurrentUser() u: AuthUser) {
    return this.requests.opportunities(u.id);
  }

  @Get('pro/opportunities/:id')
  opportunity(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.requests.opportunity(u.id, id);
  }

  @Post('pro/opportunities/:id/proposals')
  propose(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Body(new ZodPipe(createProposalSchema)) body: z.output<typeof createProposalSchema>,
  ) {
    return this.requests.propose(u.id, id, body);
  }

  @Post('pro/proposals/:id/withdraw')
  @HttpCode(204)
  async withdraw(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string): Promise<void> {
    await this.requests.withdraw(u.id, id);
  }

  // Bookings (both sides; participation checked in the service)
  @Post('bookings')
  bookPackage(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(createPackageBookingSchema))
    body: z.output<typeof createPackageBookingSchema>,
  ) {
    return this.bookings.createFromPackage(u.id, body);
  }

  @Get('bookings')
  list(@CurrentUser() u: AuthUser, @Query(new ZodPipe(listQuery)) q: z.output<typeof listQuery>) {
    return this.bookings.list(u.id, q.as);
  }

  @Get('bookings/:id')
  booking(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.bookings.get(u.id, id);
  }

  @Get('bookings/:id/conversation')
  bookingConversation(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.bookings.conversationFor(u.id, id);
  }

  @Post('bookings/:id/pay')
  @HttpCode(200)
  pay(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Body(new ZodPipe(payBookingSchema)) body: z.output<typeof payBookingSchema>,
  ) {
    return this.bookings.pay(u.id, id, body.method);
  }

  @Post('bookings/:id/status')
  @HttpCode(200)
  status(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Body(new ZodPipe(bookingStatusSchema)) body: z.output<typeof bookingStatusSchema>,
  ) {
    return this.bookings.proAction(u.id, id, body.to);
  }

  @Post('bookings/:id/confirm')
  @HttpCode(200)
  confirm(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.bookings.confirm(u.id, id);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.bookings.cancel(u.id, id);
  }

  // Multi-day jobs (PRODUCT §13, DEC-037)
  @Post('bookings/:id/stages/pay')
  @HttpCode(200)
  payStages(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Body(new ZodPipe(payStagesSchema)) body: z.output<typeof payStagesSchema>,
  ) {
    return this.stages.pay(u.id, id, body);
  }

  @Post('bookings/:id/stages/:stageId/start')
  @HttpCode(200)
  startStage(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('stageId', uuid()) stageId: string,
  ) {
    return this.stages.start(u.id, id, stageId);
  }

  @Post('bookings/:id/stages/:stageId/deliver')
  @HttpCode(200)
  deliverStage(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('stageId', uuid()) stageId: string,
  ) {
    return this.stages.deliver(u.id, id, stageId);
  }

  @Post('bookings/:id/stages/:stageId/confirm')
  @HttpCode(200)
  confirmStage(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('stageId', uuid()) stageId: string,
  ) {
    return this.stages.confirmStage(u.id, id, stageId);
  }

  @Post('bookings/:id/stages/:stageId/dispute')
  @HttpCode(200)
  disputeStage(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('stageId', uuid()) stageId: string,
    @Body(new ZodPipe(disputeStageSchema)) body: z.output<typeof disputeStageSchema>,
  ) {
    return this.stages.dispute(u.id, id, stageId, body);
  }

  @Post('bookings/:id/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.stages.checkIn(u.id, id);
  }

  @Post('bookings/:id/check-out')
  @HttpCode(200)
  checkOut(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.stages.checkOut(u.id, id);
  }

  @Post('bookings/:id/change-orders')
  @HttpCode(200)
  proposeChange(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Body(new ZodPipe(createChangeOrderSchema)) body: z.output<typeof createChangeOrderSchema>,
  ) {
    return this.stages.proposeChange(u.id, id, body);
  }

  @Post('bookings/:id/change-orders/:changeId/answer')
  @HttpCode(200)
  answerChange(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('changeId', uuid()) changeId: string,
    @Body(new ZodPipe(answerChangeOrderSchema)) body: z.output<typeof answerChangeOrderSchema>,
  ) {
    return this.stages.answerChange(u.id, id, changeId, body);
  }
}
