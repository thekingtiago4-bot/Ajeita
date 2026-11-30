import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@ajeita/db';
import { ENV, type Env } from '../../config/env.js';

/** Thin holder for the Prisma client so Nest manages its lifecycle. Use `prisma.db`. */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly db: PrismaClient;

  constructor(@Inject(ENV) env: Env) {
    this.db = createPrismaClient({ connectionString: env.DATABASE_URL });
  }

  async onModuleDestroy(): Promise<void> {
    await this.db.$disconnect();
  }
}
