import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { markNotificationsReadSchema, registerDeviceSchema } from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { NotificationsService } from './notifications.service.js';

@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  list(@CurrentUser() u: AuthUser) {
    return this.notifications.list(u.id);
  }

  @Post('notifications/read')
  @HttpCode(204)
  async read(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(markNotificationsReadSchema))
    body: z.output<typeof markNotificationsReadSchema>,
  ) {
    await this.notifications.markRead(u.id, body.ids);
  }

  @Post('me/devices')
  @HttpCode(204)
  async register(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(registerDeviceSchema)) body: z.output<typeof registerDeviceSchema>,
  ) {
    await this.notifications.registerDevice(u.id, body.token, body.platform);
  }

  @Delete('me/devices')
  @HttpCode(204)
  async unregister(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(registerDeviceSchema.pick({ token: true }))) body: { token: string },
  ) {
    await this.notifications.unregisterDevice(u.id, body.token);
  }
}
