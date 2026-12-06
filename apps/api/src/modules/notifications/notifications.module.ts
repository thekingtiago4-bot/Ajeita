import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { ExpoPushProvider, FakePushProvider, PUSH_PROVIDER } from './push.provider.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    FakePushProvider,
    ExpoPushProvider,
    {
      provide: PUSH_PROVIDER,
      inject: [ENV, FakePushProvider, ExpoPushProvider],
      useFactory: (env: Env, fake: FakePushProvider, expo: ExpoPushProvider) =>
        env.PUSH_PROVIDER === 'expo' ? expo : fake,
    },
  ],
  exports: [NotificationsService, FakePushProvider],
})
export class NotificationsModule {}
