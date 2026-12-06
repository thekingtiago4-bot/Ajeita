import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  bookingStatusSchema,
  createPackageBookingSchema,
  createProposalSchema,
  createServiceRequestSchema,
  payBookingSchema,
} from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { BookingsService } from './bookings.service.js';
import { RequestsService } from './requests.service.js';

const uuid = () => new ParseUUIDPipe();
const listQuery = z.object({ as: z.enum(['client', 'pro']).default('client') });

@Controller()
export class OrdersController {
  constructor(
    private readonly requests: RequestsService,
    private readonly bookings: BookingsService,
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
}
