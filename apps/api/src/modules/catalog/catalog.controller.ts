import { Controller, Get, Header } from '@nestjs/common';
import { type ServiceCategoryDto } from '@ajeita/shared';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('categories')
  @Header('Cache-Control', 'public, max-age=300')
  async categories(): Promise<ServiceCategoryDto[]> {
    const rows = await this.prisma.db.serviceCategory.findMany({
      where: { active: true },
      orderBy: [{ group: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      select: {
        slug: true,
        name: true,
        description: true,
        icon: true,
        mode: true,
        group: { select: { slug: true, name: true } },
      },
    });
    return rows;
  }
}
