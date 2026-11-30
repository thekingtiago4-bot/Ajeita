import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { ENV, type Env } from './config/env.js';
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
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.phone',
              'req.body.code',
            ],
          },
        }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: env.THROTTLE_LIMIT }]),
        PrismaModule,
        SmsModule,
        AuthModule,
        HealthModule,
        UsersModule,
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
