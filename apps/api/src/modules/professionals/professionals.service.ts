import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AvailabilitySlotDto,
  availabilitySchema,
  type KycDocumentKind,
  onboardingChecklist,
  type ProProfileDto,
  proProfileUpdateSchema,
  type ServicePackageDto,
  servicePackageSchema,
} from '@ajeita/shared';
import { geoPoint, Prisma } from '@ajeita/db';
import { randomUUID } from 'node:crypto';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { hmac } from '../../common/crypto.js';
import { encryptField } from '../../common/encryption.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EXTENSION, sniffMime } from '../storage/file-type.js';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider.js';

type ProfileUpdate = z.output<typeof proProfileUpdateSchema>;
type PackageInput = z.output<typeof servicePackageSchema>;

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const EDITABLE = ['DRAFT', 'REJECTED'] as const;
const KIND_FIELD = {
  DOCUMENT: 'documentFileKey',
  SELFIE: 'selfieFileKey',
  BACKGROUND_CHECK: 'backgroundCheckFileKey',
} as const satisfies Record<KycDocumentKind, string>;

const notFound = () =>
  new AppError(
    'PRO_PROFILE_NOT_FOUND',
    'Você ainda não começou o cadastro profissional.',
    HttpStatus.NOT_FOUND,
  );
const locked = () =>
  new AppError(
    'PRO_PROFILE_LOCKED',
    'Seu cadastro está em análise e não pode ser alterado agora.',
    HttpStatus.CONFLICT,
  );

@Injectable()
export class ProfessionalsService {
  private readonly encKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.encKey = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
  }

  private async profileOf(userId: string) {
    const p = await this.prisma.db.professionalProfile.findUnique({ where: { userId } });
    if (!p) throw notFound();
    return p;
  }

  async toDto(profileId: string): Promise<ProProfileDto> {
    const db = this.prisma.db;
    const p = await db.professionalProfile.findUniqueOrThrow({
      where: { id: profileId },
      include: {
        categories: {
          include: {
            category: { select: { slug: true, name: true, requiresBackgroundCheck: true } },
          },
        },
        kyc: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    const [geo] = await db.$queryRaw<Array<{ lat: number | null; lng: number | null }>>`
      SELECT ST_Y(base_location::geometry) AS lat, ST_X(base_location::geometry) AS lng
      FROM professional_profiles WHERE id = ${p.id}::uuid`;
    const kyc = p.kyc[0];
    const documents = {
      DOCUMENT: !!kyc?.documentFileKey,
      SELFIE: !!kyc?.selfieFileKey,
      BACKGROUND_CHECK: !!kyc?.backgroundCheckFileKey,
    };
    const categories = p.categories.map((c) => ({
      slug: c.category.slug,
      name: c.category.name,
      yearsExperience: c.yearsExperience,
      requiresBackgroundCheck: c.category.requiresBackgroundCheck,
    }));
    const birthDate = p.birthDate ? p.birthDate.toISOString().slice(0, 10) : null;
    const baseLocation =
      geo?.lat != null && geo.lng != null ? { lat: geo.lat, lng: geo.lng } : null;
    return {
      id: p.id,
      status: p.status,
      displayName: p.displayName,
      bio: p.bio,
      cpfLast4: p.documentLast4,
      birthDate,
      categories,
      baseLocation,
      serviceRadiusKm: Math.round(p.serviceRadiusM / 1000),
      documents,
      rejectionReason: p.rejectionReason,
      verifiedAt: p.verifiedAt?.toISOString() ?? null,
      checklist: onboardingChecklist({
        displayName: p.displayName,
        hasCpf: !!p.documentEncrypted,
        birthDate,
        categoryCount: categories.length,
        needsBackgroundCheck: categories.some((c) => c.requiresBackgroundCheck),
        hasBaseLocation: !!baseLocation,
        documents,
      }),
    };
  }

  async getMine(userId: string): Promise<ProProfileDto> {
    return this.toDto((await this.profileOf(userId)).id);
  }

  /** Idempotent: returns the existing profile or creates a DRAFT. */
  async start(userId: string): Promise<ProProfileDto> {
    const db = this.prisma.db;
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const p = await db.professionalProfile.upsert({
      where: { userId },
      create: { userId, displayName: user.name ?? 'Profissional' },
      update: {},
    });
    return this.toDto(p.id);
  }

  async update(userId: string, input: ProfileUpdate): Promise<ProProfileDto> {
    const p = await this.profileOf(userId);
    const editable = (EDITABLE as readonly string[]).includes(p.status);
    // After approval only presentation and coverage can change; identity and services go through support.
    const restricted = ['cpf', 'birthDate', 'categories'] as const;
    if (!editable && (p.status !== 'APPROVED' || restricted.some((k) => input[k] !== undefined)))
      throw locked();

    const db = this.prisma.db;
    await db.$transaction(async (tx) => {
      const data: Prisma.ProfessionalProfileUpdateInput = {};
      if (input.displayName !== undefined) data.displayName = input.displayName;
      if (input.bio !== undefined) data.bio = input.bio;
      if (input.birthDate !== undefined) data.birthDate = new Date(`${input.birthDate}T00:00:00Z`);
      if (input.serviceRadiusKm !== undefined) data.serviceRadiusM = input.serviceRadiusKm * 1000;
      if (input.cpf !== undefined) {
        data.documentType = 'CPF';
        data.documentEncrypted = encryptField(this.encKey, input.cpf);
        data.documentLast4 = input.cpf.slice(-4);
        data.documentHash = hmac(this.env.DOCUMENT_HASH_KEY, `CPF:${input.cpf}`);
      }
      if (p.status === 'REJECTED') data.status = 'DRAFT';
      try {
        await tx.professionalProfile.update({ where: { id: p.id }, data });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new AppError(
            'PRO_DOCUMENT_IN_USE',
            'Este CPF já está ligado a outro cadastro. Fale com o suporte.',
            HttpStatus.CONFLICT,
          );
        }
        throw e;
      }
      if (input.baseLocation) {
        await tx.$executeRaw`UPDATE professional_profiles SET base_location = ${geoPoint(input.baseLocation)} WHERE id = ${p.id}::uuid`;
      }
      if (input.categories) {
        const slugs = input.categories.map((c) => c.slug);
        const cats = await tx.serviceCategory.findMany({
          where: { slug: { in: slugs }, active: true },
          select: { id: true, slug: true },
        });
        if (cats.length !== slugs.length) {
          throw new AppError(
            'PRO_CATEGORY_INVALID',
            'Algum serviço escolhido não está disponível.',
            HttpStatus.BAD_REQUEST,
          );
        }
        const idBySlug = new Map(cats.map((c) => [c.slug, c.id]));
        await tx.professionalCategory.deleteMany({ where: { professionalId: p.id } });
        await tx.professionalCategory.createMany({
          data: input.categories.map((c) => ({
            professionalId: p.id,
            categoryId: idBySlug.get(c.slug) ?? '',
            yearsExperience: c.yearsExperience,
          })),
        });
      }
    });
    return this.toDto(p.id);
  }

  async uploadDocument(
    userId: string,
    kind: KycDocumentKind,
    file: Buffer,
  ): Promise<ProProfileDto> {
    const p = await this.profileOf(userId);
    if (!(EDITABLE as readonly string[]).includes(p.status)) throw locked();
    if (file.length > MAX_UPLOAD_BYTES) {
      throw new AppError(
        'UPLOAD_TOO_LARGE',
        'Arquivo muito grande (máximo 8 MB).',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const mime = sniffMime(file);
    const allowed =
      kind === 'BACKGROUND_CHECK' ? mime !== null : mime !== null && mime !== 'application/pdf';
    if (!mime || !allowed) {
      throw new AppError(
        'UPLOAD_INVALID_TYPE',
        kind === 'BACKGROUND_CHECK'
          ? 'Envie uma foto (JPG, PNG, WEBP) ou PDF.'
          : 'Envie uma foto em JPG, PNG ou WEBP.',
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      );
    }
    const key = `kyc/${p.id}/${kind.toLowerCase()}-${randomUUID()}.${EXTENSION[mime]}`;
    await this.storage.put(key, file);

    const db = this.prisma.db;
    const pending = await db.kycSubmission.findFirst({
      where: { professionalId: p.id, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    const field = KIND_FIELD[kind];
    if (pending) {
      const previous = pending[field];
      await db.kycSubmission.update({ where: { id: pending.id }, data: { [field]: key } });
      if (previous) await this.storage.delete(previous);
    } else {
      await db.kycSubmission.create({
        data: { professionalId: p.id, provider: 'manual', [field]: key },
      });
    }
    return this.toDto(p.id);
  }

  async submit(userId: string): Promise<ProProfileDto> {
    const p = await this.profileOf(userId);
    if (p.status === 'PENDING_REVIEW') return this.toDto(p.id);
    if (!(EDITABLE as readonly string[]).includes(p.status)) throw locked();
    const dto = await this.toDto(p.id);
    const missing = dto.checklist.flatMap((s) => s.missing);
    if (missing.length > 0) {
      throw new AppError(
        'PRO_PROFILE_INCOMPLETE',
        `Falta completar: ${missing.join(', ')}.`,
        HttpStatus.UNPROCESSABLE_ENTITY,
        { missing },
      );
    }
    await this.prisma.db.professionalProfile.update({
      where: { id: p.id },
      data: { status: 'PENDING_REVIEW', rejectionReason: null },
    });
    return this.toDto(p.id);
  }

  // ───── Availability ─────

  async getAvailability(userId: string): Promise<AvailabilitySlotDto[]> {
    const p = await this.profileOf(userId);
    return this.prisma.db.availabilitySlot.findMany({
      where: { professionalId: p.id },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
      select: { weekday: true, startMinute: true, endMinute: true },
    });
  }

  async setAvailability(
    userId: string,
    input: z.output<typeof availabilitySchema>,
  ): Promise<AvailabilitySlotDto[]> {
    const p = await this.profileOf(userId);
    if (p.status === 'SUSPENDED') throw locked();
    await this.prisma.db.$transaction([
      this.prisma.db.availabilitySlot.deleteMany({ where: { professionalId: p.id } }),
      this.prisma.db.availabilitySlot.createMany({
        data: input.slots.map((s) => ({ ...s, professionalId: p.id })),
      }),
    ]);
    return this.getAvailability(userId);
  }

  // ───── Packages ─────

  private packageDto(pk: {
    id: string;
    title: string;
    description: string | null;
    priceCents: number;
    durationMin: number;
    active: boolean;
    category: { slug: string };
  }): ServicePackageDto {
    return {
      id: pk.id,
      categorySlug: pk.category.slug,
      title: pk.title,
      description: pk.description,
      priceCents: pk.priceCents,
      durationMin: pk.durationMin,
      active: pk.active,
    };
  }

  async listPackages(userId: string): Promise<ServicePackageDto[]> {
    const p = await this.profileOf(userId);
    const rows = await this.prisma.db.servicePackage.findMany({
      where: { professionalId: p.id },
      orderBy: { createdAt: 'asc' },
      include: { category: { select: { slug: true } } },
    });
    return rows.map((r) => this.packageDto(r));
  }

  /** Package category must be one the professional offers. */
  private async categoryIdFor(professionalId: string, slug: string): Promise<string> {
    const link = await this.prisma.db.professionalCategory.findFirst({
      where: { professionalId, category: { slug } },
      select: { categoryId: true },
    });
    if (!link)
      throw new AppError(
        'PRO_CATEGORY_INVALID',
        'Escolha um dos serviços que você oferece.',
        HttpStatus.BAD_REQUEST,
      );
    return link.categoryId;
  }

  async createPackage(userId: string, input: PackageInput): Promise<ServicePackageDto> {
    const p = await this.profileOf(userId);
    if (p.status === 'SUSPENDED') throw locked();
    const count = await this.prisma.db.servicePackage.count({ where: { professionalId: p.id } });
    if (count >= 20)
      throw new AppError('PRO_PACKAGE_LIMIT', 'Você pode ter até 20 pacotes.', HttpStatus.CONFLICT);
    const row = await this.prisma.db.servicePackage.create({
      data: {
        professionalId: p.id,
        categoryId: await this.categoryIdFor(p.id, input.categorySlug),
        title: input.title,
        description: input.description ?? null,
        priceCents: input.priceCents,
        durationMin: input.durationMin,
        active: input.active ?? true,
      },
      include: { category: { select: { slug: true } } },
    });
    return this.packageDto(row);
  }

  async updatePackage(
    userId: string,
    id: string,
    input: Partial<PackageInput>,
  ): Promise<ServicePackageDto> {
    const p = await this.profileOf(userId);
    const owned = await this.prisma.db.servicePackage.findFirst({
      where: { id, professionalId: p.id },
      select: { id: true },
    });
    if (!owned)
      throw new AppError('PRO_PACKAGE_NOT_FOUND', 'Pacote não encontrado.', HttpStatus.NOT_FOUND);
    const { categorySlug, ...rest } = input;
    const row = await this.prisma.db.servicePackage.update({
      where: { id },
      data: {
        ...rest,
        ...(categorySlug ? { categoryId: await this.categoryIdFor(p.id, categorySlug) } : {}),
      },
      include: { category: { select: { slug: true } } },
    });
    return this.packageDto(row);
  }

  async deletePackage(userId: string, id: string): Promise<void> {
    const p = await this.profileOf(userId);
    const res = await this.prisma.db.servicePackage.deleteMany({
      where: { id, professionalId: p.id },
    });
    if (res.count === 0)
      throw new AppError('PRO_PACKAGE_NOT_FOUND', 'Pacote não encontrado.', HttpStatus.NOT_FOUND);
  }
}
