import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Admin API (Sprint 9 expands this). Every route requires ADMIN or SUPPORT. */
@Roles('ADMIN', 'SUPPORT')
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('stats')
  async stats() {
    const db = this.prisma.db;
    const [users, pendingProfessionals, openRequests] = await Promise.all([
      db.user.count({ where: { deletedAt: null } }),
      db.professionalProfile.count({ where: { status: 'PENDING_REVIEW' } }),
      db.serviceRequest.count({ where: { status: 'OPEN' } }),
    ]);
    return { users, pendingProfessionals, openRequests };
  }
}
