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
