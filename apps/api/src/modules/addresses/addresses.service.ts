import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AddressDto,
  addressInputSchema,
  addressUpdateSchema,
  MAX_ADDRESSES_PER_USER,
} from '@ajeita/shared';
import { geoPoint, Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { GEOCODING_PROVIDER, type GeocodingProvider } from '../geocoding/geocoding.provider.js';
import { PrismaService } from '../prisma/prisma.service.js';

type CreateInput = z.output<typeof addressInputSchema>;
type UpdateInput = z.output<typeof addressUpdateSchema>;

interface AddressRow {
  id: string;
  label: string | null;
  zip: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  is_default: boolean;
  location_source: 'GPS' | 'CITY' | null;
}

const toDto = (r: AddressRow): AddressDto => ({
  id: r.id,
  label: r.label,
  zip: r.zip,
  street: r.street,
  number: r.number,
  complement: r.complement,
  district: r.district,
  city: r.city,
  state: r.state,
  location: r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null,
  locationApproximate: r.location_source === 'CITY',
  isDefault: r.is_default,
});

const notFound = () =>
  new AppError('ADDRESS_NOT_FOUND', 'Endereço não encontrado.', HttpStatus.NOT_FOUND);

@Injectable()
export class AddressesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GEOCODING_PROVIDER) private readonly geocoder: GeocodingProvider,
  ) {}

  async list(userId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.db.$queryRaw<AddressRow[]>`
      SELECT id, label, zip, street, number, complement, district, city, state, is_default, location_source,
             ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM addresses WHERE user_id = ${userId}::uuid
      ORDER BY is_default DESC, created_at DESC`;
    return rows.map(toDto);
  }

  private async getOwned(userId: string, id: string): Promise<AddressDto> {
    const all = await this.list(userId);
    const found = all.find((a) => a.id === id);
    if (!found) throw notFound();
    return found;
  }

  async create(userId: string, input: CreateInput): Promise<AddressDto> {
    const geo = input.location ? null : await this.geocoder.geocode(input);
    const point = input.location ?? geo?.point;
    const source = input.location ? 'GPS' : geo ? 'CITY' : null;
    const id = await this.prisma.db.$transaction(async (tx) => {
      // Serialize per user so the max-count check holds under concurrency.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'addr:' + userId}))`;
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES_PER_USER) {
        throw new AppError(
          'ADDRESS_LIMIT',
          `Você pode salvar até ${MAX_ADDRESSES_PER_USER} endereços.`,
          HttpStatus.CONFLICT,
        );
      }
      const makeDefault = input.isDefault === true || count === 0;
      if (makeDefault)
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      const created = await tx.address.create({
        data: {
          userId,
          label: input.label ?? null,
          zip: input.zip,
          street: input.street,
          number: input.number,
          complement: input.complement ?? null,
          district: input.district,
          city: input.city,
          state: input.state,
          isDefault: makeDefault,
        },
        select: { id: true },
      });
      if (point && source) {
        await tx.$executeRaw`UPDATE addresses SET location = ${geoPoint(point)}, location_source = ${source}::"LocationSource" WHERE id = ${created.id}::uuid`;
      }
      return created.id;
    });
    return this.getOwned(userId, id);
  }

  async update(userId: string, id: string, input: UpdateInput): Promise<AddressDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const owned = await tx.address.findFirst({ where: { id, userId }, select: { id: true } });
      if (!owned) throw notFound();
      if (input.isDefault === true) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const { location, isDefault, ...fields } = input;
      await tx.address.update({
        where: { id },
        data: { ...fields, ...(isDefault === true ? { isDefault: true } : {}) },
      });
      if (location) {
        await tx.$executeRaw`UPDATE addresses SET location = ${geoPoint(location)}, location_source = 'GPS' WHERE id = ${id}::uuid`;
      }
    });
    return this.getOwned(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const owned = await tx.address.findFirst({
        where: { id, userId },
        select: { isDefault: true },
      });
      if (!owned) throw notFound();
      try {
        await tx.address.delete({ where: { id } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
          throw new AppError(
            'ADDRESS_IN_USE',
            'Este endereço está ligado a um pedido e não pode ser removido.',
            HttpStatus.CONFLICT,
          );
        }
        throw e;
      }
      if (owned.isDefault) {
        const next = await tx.address.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
  }
}
