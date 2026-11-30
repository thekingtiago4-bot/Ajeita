import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { PRO_STATUSES, rejectProfessionalSchema } from '@ajeita/shared';
import { type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { type AuthUser, CurrentUser, Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EXTENSION, sniffMime } from '../storage/file-type.js';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider.js';
import { ProfessionalsService } from './professionals.service.js';

const listQuery = z.object({ status: z.enum(PRO_STATUSES).default('PENDING_REVIEW') });
const kindParam = z.enum(['document', 'selfie', 'background-check']);
const FIELD = {
  document: 'documentFileKey',
  selfie: 'selfieFileKey',
  'background-check': 'backgroundCheckFileKey',
} as const;

/** Review queue for professional sign-ups (Sprint 4 minimal admin; the web panel comes in Sprint 9). */
@Roles('ADMIN', 'SUPPORT')
@Controller('admin/professionals')
export class AdminProfessionalsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pros: ProfessionalsService,
    private readonly audit: AuditService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  @Get()
  async list(@Query(new ZodPipe(listQuery)) q: z.output<typeof listQuery>) {
    const rows = await this.prisma.db.professionalProfile.findMany({
      where: { status: q.status },
      orderBy: { updatedAt: 'asc' },
      take: 100,
      select: {
        id: true,
        displayName: true,
        status: true,
        updatedAt: true,
        categories: { select: { category: { select: { slug: true, name: true } } } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      displayName: r.displayName,
      status: r.status,
      waitingSince: r.updatedAt.toISOString(),
      categories: r.categories.map((c) => c.category.name),
    }));
  }

  @Get(':id')
  async detail(@Param('id', new ParseUUIDPipe()) id: string) {
    const exists = await this.prisma.db.professionalProfile.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!exists)
      throw new AppError('NOT_FOUND', 'Profissional não encontrado.', HttpStatus.NOT_FOUND);
    return this.pros.toDto(id);
  }

  /** Streams a KYC file. Every access is audited (LGPD: sensitive personal data). */
  @Get(':id/documents/:kind')
  async document(
    @CurrentUser() admin: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('kind', new ZodPipe(kindParam)) kind: z.output<typeof kindParam>,
    @Res() res: Response,
  ): Promise<void> {
    const kyc = await this.prisma.db.kycSubmission.findFirst({
      where: { professionalId: id },
      orderBy: { createdAt: 'desc' },
    });
    const key = kyc?.[FIELD[kind]];
    if (!key) throw new AppError('NOT_FOUND', 'Documento não enviado.', HttpStatus.NOT_FOUND);
    const file = await this.storage.get(key);
    await this.audit.record({
      actorId: admin.id,
      action: 'kyc.view',
      entity: 'professional',
      entityId: id,
      after: { kind },
    });
    const mime = sniffMime(file) ?? 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${kind}.${mime in EXTENSION ? EXTENSION[mime as keyof typeof EXTENSION] : 'bin'}"`,
    );
    res.send(file);
  }

  @Post(':id/approve')
  @HttpCode(200)
  async approve(@CurrentUser() admin: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    const db = this.prisma.db;
    await db.$transaction(async (tx) => {
      const p = await tx.professionalProfile.findUnique({
        where: { id },
        select: { status: true, userId: true },
      });
      if (!p) throw new AppError('NOT_FOUND', 'Profissional não encontrado.', HttpStatus.NOT_FOUND);
      const res = await tx.professionalProfile.updateMany({
        where: { id, status: 'PENDING_REVIEW' },
        data: { status: 'APPROVED', verifiedAt: new Date(), rejectionReason: null },
      });
      if (res.count !== 1) {
        throw new AppError(
          'PRO_NOT_PENDING',
          'Este cadastro não está aguardando análise.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.kycSubmission.updateMany({
        where: { professionalId: id, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date() },
      });
      const user = await tx.user.findUniqueOrThrow({
        where: { id: p.userId },
        select: { roles: true },
      });
      if (!user.roles.includes('PROFESSIONAL')) {
        await tx.user.update({
          where: { id: p.userId },
          data: { roles: { set: [...user.roles, 'PROFESSIONAL'] } },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'professional.approve',
          entity: 'professional',
          entityId: id,
          before: { status: p.status },
          after: { status: 'APPROVED' },
        },
      });
    });
    return this.pros.toDto(id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  async reject(
    @CurrentUser() admin: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(rejectProfessionalSchema)) body: z.output<typeof rejectProfessionalSchema>,
  ) {
    const res = await this.prisma.db.professionalProfile.updateMany({
      where: { id, status: 'PENDING_REVIEW' },
      data: { status: 'REJECTED', rejectionReason: body.reason },
    });
    if (res.count !== 1)
      throw new AppError(
        'PRO_NOT_PENDING',
        'Este cadastro não está aguardando análise.',
        HttpStatus.CONFLICT,
      );
    await this.audit.record({
      actorId: admin.id,
      action: 'professional.reject',
      entity: 'professional',
      entityId: id,
      before: { status: 'PENDING_REVIEW' },
      after: { status: 'REJECTED', reason: body.reason },
    });
    return this.pros.toDto(id);
  }
}
