import { Controller, Get } from '@nestjs/common';
import { AppError } from '../../common/app-error.js';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  live(): { status: 'ok'; uptimeSec: number } {
    return { status: 'ok', uptimeSec: Math.round(process.uptime()) };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; db: 'ok' }> {
    try {
      await this.prisma.db.$queryRaw`SELECT 1`;
      return { status: 'ok', db: 'ok' };
    } catch {
      throw new AppError('NOT_READY', 'Banco de dados indisponível.', 503);
    }
  }
}
