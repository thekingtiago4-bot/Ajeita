import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { sendMessageSchema } from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ConversationsService } from './conversations.service.js';

const pageQuery = z.object({ before: z.iso.datetime().optional() });

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.conversations.list(u.id);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.conversations.get(u.id, id);
  }

  @Get(':id/messages')
  messages(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodPipe(pageQuery)) q: z.output<typeof pageQuery>,
  ) {
    return this.conversations.messages(u.id, id, q.before);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/messages')
  send(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(sendMessageSchema)) body: z.output<typeof sendMessageSchema>,
  ) {
    return this.conversations.send(u.id, id, body.body);
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.conversations.markRead(u.id, id);
  }
}
