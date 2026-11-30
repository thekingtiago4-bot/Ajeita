import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export interface CreatePrismaOptions {
  connectionString: string;
  /** Max pool size (pg). */
  max?: number;
}

export function createPrismaClient({
  connectionString,
  max = 10,
}: CreatePrismaOptions): PrismaClient {
  const adapter = new PrismaPg({ connectionString, max });
  return new PrismaClient({ adapter });
}

export { PrismaClient };
