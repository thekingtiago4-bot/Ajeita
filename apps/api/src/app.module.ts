import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { ENV, type Env } from './config/env.js';
import { AddressesModule } from './modules/addresses/addresses.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { ProfessionalsModule } from './modules/professionals/professionals.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { GeocodingModule } from './modules/geocoding/geocoding.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { DispatchModule } from './modules/dispatch/dispatch.module.js';
import { RecurringModule } from './modules/recurring/recurring.module.js';
import { ConversationsModule } from './modules/conversations/conversations.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PrismaModule } from './modules/prisma/prisma.module.js';
import { SmsModule } from './modules/sms/sms.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            // LGPD: log only what is needed to trace a request — no IP, headers or body.
            serializers: {
              req: (req: { id?: unknown; method?: string; url?: string }) => ({
                id: req.id,
                method: req.method,
                url: req.url?.split('?')[0],
              }),
              res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
            },
            redact: ['req.headers', 'req.body', 'req.remoteAddress'],
          },
        }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: env.THROTTLE_LIMIT }]),
        PrismaModule,
        SmsModule,
        StorageModule,
        AuditModule,
        GeocodingModule,
        RealtimeModule,
        NotificationsModule,
        PaymentsModule,
        ConversationsModule,
        AuthModule,
        HealthModule,
        UsersModule,
        AddressesModule,
        ProfessionalsModule,
        SearchModule,
        OrdersModule,
        DispatchModule,
        RecurringModule,
        CatalogModule,
        AdminModule,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
        ...(env.THROTTLE_DISABLED ? [] : [{ provide: APP_GUARD, useClass: ThrottlerGuard }]),
      ],
      exports: [ENV],
    };
  }
}
