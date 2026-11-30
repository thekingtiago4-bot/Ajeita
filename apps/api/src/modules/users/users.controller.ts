import { Body, Controller, Get, Patch } from '@nestjs/common';
import { type MeDto, updateMeSchema } from '@ajeita/shared';
import { z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

const meSelect = {
  id: true,
  phone: true,
  name: true,
  email: true,
  roles: true,
  createdAt: true,
} as const;

@Controller('me')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async me(@CurrentUser() user: AuthUser): Promise<MeDto> {
    const u = await this.prisma.db.user.findFirst({
      where: { id: user.id, deletedAt: null },
      select: meSelect,
    });
    if (!u) throw new AppError('NOT_FOUND', 'Conta não encontrada.', 404);
    return { ...u, createdAt: u.createdAt.toISOString() };
  }

  @Patch()
  async update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(updateMeSchema)) body: z.output<typeof updateMeSchema>,
  ): Promise<MeDto> {
    const u = await this.prisma.db.user.update({
      where: { id: user.id },
      data: body,
      select: meSelect,
    });
    return { ...u, createdAt: u.createdAt.toISOString() };
  }
}
