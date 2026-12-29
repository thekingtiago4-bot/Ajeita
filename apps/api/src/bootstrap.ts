import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { type Env } from './config/env.js';

/** Shared setup for main.ts and tests, so tests exercise the real pipeline. */
export function configureApp(app: INestApplication, env: Env): INestApplication {
  app.setGlobalPrefix('v1');
  if (env.TRUST_PROXY_HOPS > 0) {
    (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set(
      'trust proxy',
      env.TRUST_PROXY_HOPS,
    );
  }
  app.use(helmet());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: false });
  app.enableShutdownHooks();
  return app;
}

export async function createApp(env: Env): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(env), { bufferLogs: true, rawBody: true });
  app.useLogger(app.get(Logger));
  return configureApp(app, env);
}
