import { z } from 'zod';
import { isValidCpf, normalizeBrMobile } from './br.js';

export const ROLES = ['CLIENT', 'PROFESSIONAL', 'SUPPORT', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const e164 = normalizeBrMobile(v);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'Informe um celular válido com DDD.' });
      return z.NEVER;
    }
    return e164;
  });

export const otpCodeSchema = z.string().regex(/^\d{6}$/, 'O código tem 6 dígitos.');

export const requestOtpSchema = z.object({ phone: phoneSchema });
export type RequestOtpInput = z.input<typeof requestOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: otpCodeSchema,
  /** Required on first sign-up; ignored for existing accounts. */
  name: z.string().trim().min(2).max(80).optional(),
  acceptTerms: z.boolean().optional(),
});
export type VerifyOtpInput = z.input<typeof verifyOtpSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

export const cpfSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ''))
  .refine(isValidCpf, 'CPF inválido.');

export const latLngSchema = z.object({
  lat: z.number().min(-34).max(6),
  lng: z.number().min(-74).max(-28),
});
export type LatLng = z.infer<typeof latLngSchema>;

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.email().max(160).nullable(),
  })
  .partial();

export const paginationSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

export interface MeDto {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  roles: Role[];
  createdAt: string;
}

export interface ServiceCategoryDto {
  slug: string;
  name: string;
  description: string;
  icon: string;
  mode: 'SCHEDULED' | 'URGENT' | 'BOTH';
  group: { slug: string; name: string };
}

export const BR_STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

const text = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max);

export const addressInputSchema = z.object({
  label: z.string().trim().max(30).optional(),
  zip: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length === 8, 'CEP deve ter 8 dígitos.')
    .transform((v) => `${v.slice(0, 5)}-${v.slice(5)}`),
  street: text(2, 120, 'Informe a rua.'),
  number: text(1, 10, 'Informe o número (ou "s/n").'),
  complement: z.string().trim().max(60).optional(),
  district: text(2, 80, 'Informe o bairro.'),
  city: text(2, 80, 'Informe a cidade.'),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (v): v is (typeof BR_STATES)[number] => (BR_STATES as readonly string[]).includes(v),
      'UF inválida.',
    ),
  location: latLngSchema.optional(),
  isDefault: z.boolean().optional(),
});
export type AddressInput = z.input<typeof addressInputSchema>;

export const addressUpdateSchema = addressInputSchema.partial();

export interface AddressDto {
  id: string;
  label: string | null;
  zip: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
  location: LatLng | null;
  /** True when the point is the city centroid (no GPS); search results are less precise. */
  locationApproximate: boolean;
  isDefault: boolean;
}

/** "Rua das Acácias, 120 — Centro" */
export function formatAddressLine(a: Pick<AddressDto, 'street' | 'number' | 'district'>): string {
  return `${a.street}, ${a.number} — ${a.district}`;
}

export const MAX_ADDRESSES_PER_USER = 10;

/** Step-up check before sensitive money actions (SECURITY.md §auth, DEC-039). */
export const verifyReauthSchema = z.object({ code: otpCodeSchema });
export const REAUTH_HEADER = 'x-reauth-token';
export const REAUTH_TTL_SEC = 300;
export interface ReauthTokenDto {
  reauthToken: string;
  expiresInSec: number;
}
