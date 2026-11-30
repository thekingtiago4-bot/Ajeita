import { type LatLng } from '@ajeita/shared';
import { Prisma } from './generated/prisma/client.js';

/**
 * PostGIS helpers. Prisma cannot read/write `geography` columns, so geo access goes through
 * tagged-template raw SQL (parameterized — never $queryRawUnsafe with user input).
 */

/** SQL fragment for a geography point. Note PostGIS order is (lng, lat). */
export function geoPoint({ lat, lng }: LatLng): Prisma.Sql {
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}::double precision, ${lat}::double precision), 4326)::geography`;
}

export interface NearbyProfessionalRow {
  id: string;
  user_id: string;
  display_name: string;
  distance_m: number;
}
