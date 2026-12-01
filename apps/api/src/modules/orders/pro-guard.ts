import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/app-error.js';
import { type PrismaService } from '../prisma/prisma.service.js';

/** Professional actions require an APPROVED profile (CLAUDE.md §3). Returns the profile id. */
export async function approvedProfessional(prisma: PrismaService, userId: string) {
  const p = await prisma.db.professionalProfile.findUnique({
    where: { userId },
    select: { id: true, status: true, proPlanUntil: true },
  });
  if (!p || p.status !== 'APPROVED') {
    throw new AppError(
      'PRO_NOT_APPROVED',
      'Seu cadastro profissional precisa estar aprovado.',
      HttpStatus.FORBIDDEN,
    );
  }
  return p;
}
