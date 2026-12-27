import { z } from 'zod';
import { type Cents } from './money.js';
import { SAO_PAULO_OFFSET_MIN } from './orders.js';
import { estimateUrgentPrice } from './pricing.js';
import { latLngSchema } from './schemas.js';

// ───── Dispatch rules (PRODUCT §4.4) ─────

/** Radius of each dispatch wave, in km. */
export const DISPATCH_WAVES_KM = [3, 6, 10, 20] as const;
/** How long each wave waits for an accept before widening. */
export const DISPATCH_WAVE_MS = 30_000;
/** A professional counts as reachable only if their position is this fresh. */
export const PRESENCE_FRESH_MS = 5 * 60_000;
/** Categories that carry a destination (the price follows the trip). */
export const DESTINATION_CATEGORIES = ['guincho'] as const;
/** Approach distance priced when no professional is online yet (km). */
export const DEFAULT_APPROACH_KM = 5;
/** A tow destination closer than this to the pickup is almost certainly a mistake. */
export const MIN_TRIP_M = 300;
export const URGENT_NIGHT_SURCHARGE_BPS = 2000;
export const URGENT_SPREAD_BPS = 1500;

export function requiresDestination(categorySlug: string): boolean {
  return (DESTINATION_CATEGORIES as readonly string[]).includes(categorySlug);
}

/**
 * Wave in effect `elapsedMs` after the call started: 0..3, or null once the last wave ran out
 * (the call ends without charge).
 */
export function dispatchWave(elapsedMs: number): number | null {
  if (elapsedMs < 0) return 0;
  const wave = Math.floor(elapsedMs / DISPATCH_WAVE_MS);
  return wave < DISPATCH_WAVES_KM.length ? wave : null;
}

/** When the search gives up (end of the last wave). */
export function dispatchDeadline(startedAt: Date): Date {
  return new Date(startedAt.getTime() + DISPATCH_WAVES_KM.length * DISPATCH_WAVE_MS);
}

/** Great-circle distance in meters (display/pricing only; queries use PostGIS). */
export function haversineM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Price range for an urgent call. Tow: base + R$/km of the trip (road ≈ 1.3 × straight line).
 * Others: base + R$/km of the approach (nearest online professional, or a default).
 */
export function quoteUrgent(
  pricing: { baseCents: Cents; perKmCents: Cents },
  input: { tripM: number | null; approachM: number | null },
  at: Date,
): { estimateCents: Cents; minCents: Cents; maxCents: Cents; pricedKm: number } {
  const meters =
    input.tripM !== null
      ? Math.round(input.tripM * 1.3)
      : Math.min(input.approachM ?? DEFAULT_APPROACH_KM * 1000, 20_000);
  const hour = new Date(at.getTime() + SAO_PAULO_OFFSET_MIN * 60_000).getUTCHours();
  const q = estimateUrgentPrice(
    { ...pricing, nightSurchargeBps: URGENT_NIGHT_SURCHARGE_BPS, spreadBps: URGENT_SPREAD_BPS },
    meters,
    hour,
  );
  return { ...q, pricedKm: Math.round(meters / 100) / 10 };
}

/** Rough arrival time in minutes for an approach distance (city traffic ≈ 20 km/h + 5 min). */
export function etaMinutes(approachM: number): number {
  return Math.round(5 + (approachM / 1000 / 20) * 60);
}

// ───── Schemas ─────

const label = z.string().trim().min(1).max(120);

export const urgentQuoteSchema = z.object({
  categorySlug: z.string().min(1).max(64),
  pickup: latLngSchema,
  destination: latLngSchema.optional(),
});
export type UrgentQuoteInput = z.input<typeof urgentQuoteSchema>;

export const createUrgentSchema = urgentQuoteSchema.extend({
  pickupLabel: label,
  destinationLabel: label.optional(),
  note: z.string().trim().max(300).optional(),
  method: z.enum(['PIX', 'CARD']),
});
export type CreateUrgentInput = z.input<typeof createUrgentSchema>;

export const presenceSchema = z
  .object({ online: z.boolean(), location: latLngSchema.optional() })
  .refine((v) => !v.online || v.location, {
    message: 'Ative a localização para ficar online.',
    path: ['location'],
  });
export type PresenceInput = z.input<typeof presenceSchema>;

// ───── DTOs ─────

export interface UrgentQuoteDto {
  estimateCents: Cents;
  minCents: Cents;
  maxCents: Cents;
  pricedKm: number;
  /** Online professionals of the category within the widest wave. */
  onlineNearby: number;
  /** Minutes for the nearest one, when someone is online. */
  etaMin: number | null;
}

export type UrgentCallStatus = 'SEARCHING' | 'ASSIGNED' | 'NO_PROFESSIONAL' | 'CANCELLED';

export interface UrgentCallDto {
  id: string;
  status: UrgentCallStatus;
  category: { slug: string; name: string; icon: string };
  pickupLabel: string;
  destinationLabel: string | null;
  quote: Pick<UrgentQuoteDto, 'estimateCents' | 'minCents' | 'maxCents'>;
  /** Current wave (0-based) and its radius while searching. */
  wave: number;
  radiusKm: number;
  notifiedCount: number;
  bookingId: string | null;
  searchEndsAt: string;
  createdAt: string;
}

/** What an online professional sees: no exact address until accepted. */
export interface DispatchOfferDto {
  id: string;
  requestId: string;
  category: { slug: string; name: string; icon: string };
  note: string | null;
  distanceKm: number;
  tripKm: number | null;
  estimateCents: Cents;
  professionalNetCents: Cents;
  expiresAt: string;
  createdAt: string;
}

export interface PresenceDto {
  online: boolean;
  lastLocationAt: string | null;
  /** Approved urgent categories; empty means the toggle is not offered. */
  urgentCategories: string[];
}
