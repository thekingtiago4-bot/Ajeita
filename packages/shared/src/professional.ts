import { z } from 'zod';
import { isValidCpf } from './br.js';
import { latLngSchema, type LatLng } from './schemas.js';

export const PRO_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;
export type ProStatus = (typeof PRO_STATUSES)[number];

export const MAX_PRO_CATEGORIES = 5;
export const MIN_PRO_AGE = 18;
export const SERVICE_RADIUS_OPTIONS_KM = [3, 5, 10, 20, 30, 50] as const;

/** Whole years between birth date and `now` (UTC dates). */
export function ageOn(birthDate: string, now: Date = new Date()): number {
  const [y, m, d] = birthDate.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  const beforeBirthday =
    now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.');

export const proProfileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(2, 'Informe seu nome profissional.').max(60),
    bio: z.string().trim().max(600).nullable(),
    cpf: z
      .string()
      .transform((v) => v.replace(/\D/g, ''))
      .refine(isValidCpf, 'CPF inválido.'),
    birthDate: isoDate
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Data inválida.')
      .refine((v) => ageOn(v) >= MIN_PRO_AGE, `É preciso ter ${MIN_PRO_AGE} anos ou mais.`)
      .refine((v) => ageOn(v) <= 100, 'Data inválida.'),
    categories: z
      .array(
        z.object({
          slug: z.string().min(2).max(60),
          yearsExperience: z.number().int().min(0).max(60).default(0),
        }),
      )
      .min(1, 'Escolha pelo menos um serviço.')
      .max(MAX_PRO_CATEGORIES, `Escolha até ${MAX_PRO_CATEGORIES} serviços.`)
      .refine((list) => new Set(list.map((c) => c.slug)).size === list.length, 'Serviço repetido.'),
    baseLocation: latLngSchema,
    serviceRadiusKm: z.number().int().min(1).max(100),
  })
  .partial();
export type ProProfileUpdate = z.input<typeof proProfileUpdateSchema>;

export const availabilitySlotSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((s) => s.startMinute < s.endMinute, 'O fim precisa ser depois do início.');

export const availabilitySchema = z
  .object({ slots: z.array(availabilitySlotSchema).max(28) })
  .refine(({ slots }) => {
    const byDay = new Map<number, Array<{ startMinute: number; endMinute: number }>>();
    for (const s of slots) byDay.set(s.weekday, [...(byDay.get(s.weekday) ?? []), s]);
    for (const list of byDay.values()) {
      const sorted = [...list].sort((a, b) => a.startMinute - b.startMinute);
      for (let i = 1; i < sorted.length; i++) {
        if ((sorted[i]?.startMinute ?? 0) < (sorted[i - 1]?.endMinute ?? 0)) return false;
      }
    }
    return true;
  }, 'Há horários sobrepostos no mesmo dia.');
export type AvailabilityInput = z.input<typeof availabilitySchema>;

export const servicePackageSchema = z.object({
  categorySlug: z.string().min(2).max(60),
  title: z.string().trim().min(3, 'Dê um nome ao pacote.').max(80),
  description: z.string().trim().max(400).optional(),
  priceCents: z.number().int().min(1000, 'Preço mínimo de R$ 10.').max(10_000_000),
  durationMin: z
    .number()
    .int()
    .min(15)
    .max(24 * 60),
  active: z.boolean().optional(),
});
export type ServicePackageInput = z.input<typeof servicePackageSchema>;

export const rejectProfessionalSchema = z.object({
  reason: z.string().trim().min(5, 'Explique o motivo para o profissional.').max(500),
});

export const KYC_DOCUMENT_KINDS = ['DOCUMENT', 'SELFIE', 'BACKGROUND_CHECK'] as const;
export type KycDocumentKind = (typeof KYC_DOCUMENT_KINDS)[number];

export interface ProProfileDto {
  id: string;
  status: ProStatus;
  displayName: string;
  bio: string | null;
  cpfLast4: string | null;
  birthDate: string | null;
  categories: Array<{
    slug: string;
    name: string;
    yearsExperience: number;
    requiresBackgroundCheck: boolean;
  }>;
  baseLocation: LatLng | null;
  serviceRadiusKm: number;
  documents: Record<KycDocumentKind, boolean>;
  rejectionReason: string | null;
  verifiedAt: string | null;
  checklist: OnboardingStep[];
}

export interface AvailabilitySlotDto {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface ServicePackageDto {
  id: string;
  categorySlug: string;
  title: string;
  description: string | null;
  priceCents: number;
  durationMin: number;
  active: boolean;
}

export type OnboardingStepKey = 'identity' | 'services' | 'area' | 'documents';
export interface OnboardingStep {
  key: OnboardingStepKey;
  done: boolean;
  missing: string[];
}

/** What is still missing before a professional can submit for review (pure; used by API and app). */
export function onboardingChecklist(p: {
  displayName: string | null;
  hasCpf: boolean;
  birthDate: string | null;
  categoryCount: number;
  needsBackgroundCheck: boolean;
  hasBaseLocation: boolean;
  documents: Record<KycDocumentKind, boolean>;
}): OnboardingStep[] {
  const step = (key: OnboardingStepKey, missing: Array<string | false>): OnboardingStep => {
    const m = missing.filter((x): x is string => typeof x === 'string');
    return { key, done: m.length === 0, missing: m };
  };
  return [
    step('identity', [
      !p.displayName && 'Nome profissional',
      !p.hasCpf && 'CPF',
      !p.birthDate && 'Data de nascimento',
    ]),
    step('services', [p.categoryCount === 0 && 'Pelo menos um serviço']),
    step('area', [!p.hasBaseLocation && 'Local de atendimento']),
    step('documents', [
      !p.documents.DOCUMENT && 'Foto do documento',
      !p.documents.SELFIE && 'Selfie',
      p.needsBackgroundCheck && !p.documents.BACKGROUND_CHECK && 'Certidão de antecedentes',
    ]),
  ];
}

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** 480 → "08:00" */
export function minuteToHHMM(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
