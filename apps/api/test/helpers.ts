import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';

export async function createTestApp(
  overrides: Record<string, string> = {},
): Promise<INestApplication> {
  const env = loadEnv({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent', ...overrides });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] }).compile();
  const app = configureApp(moduleRef.createNestApplication(), env);
  await app.init();
  return app;
}

/** Typed accessor (Nest types getHttpServer() as any). */
export function http(app: INestApplication): Server {
  return app.getHttpServer() as Server;
}
