import { Injectable } from '@nestjs/common';
import { type Prisma } from '@ajeita/db';
import { PrismaService } from '../prisma/prisma.service.js';

/** Append-only log of administrative actions (SECURITY §5). Never store PII values in before/after. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: {
    actorId: string;
    action: string;
    entity: string;
    entityId: string;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
  }): Promise<void> {
    await this.prisma.db.auditLog.create({ data: entry });
  }
}
