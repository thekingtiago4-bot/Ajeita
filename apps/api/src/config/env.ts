import { z } from 'zod';

const secret = (name: string) => z.string().min(32, `${name} must have at least 32 characters`);

const envSchema = z
  .object({
    /** Required, no default: a deploy that forgets it must not boot with dev secrets (fail closed). */
    NODE_ENV: z.enum(['development', 'test', 'production']),
    /** Number of reverse-proxy hops to trust for client IP (0 = none). Never "true": X-Forwarded-For is spoofable. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    PORT: z.coerce.number().int().positive().default(3333),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000,http://localhost:8081')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    DATABASE_URL: z
      .string()
      .url()
      .default('postgresql://ajeita:ajeita_dev@localhost:5432/ajeita_dev'),
    JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET').default(
      'dev-only-access-secret-change-me-0123456789',
    ),
    JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    OTP_PEPPER: secret('OTP_PEPPER').default('dev-only-otp-pepper-change-me-0123456789abc'),
    OTP_TTL_SEC: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    /** Max OTP requests per phone within OTP_WINDOW_SEC. */
    OTP_MAX_PER_WINDOW: z.coerce.number().int().min(1).default(3),
    OTP_WINDOW_SEC: z.coerce.number().int().min(60).default(600),
    OTP_RESEND_COOLDOWN_SEC: z.coerce.number().int().min(0).default(60),
    SMS_PROVIDER: z.enum(['fake']).default('fake'),
    /** fake = simulated provider (dev/test/demo, DEC-038). Real adapters come with the contract. */
    PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
    /** HMAC key for provider webhooks (the fake provider signs with it too). */
    PAYMENT_WEBHOOK_SECRET: secret('PAYMENT_WEBHOOK_SECRET').default(
      'dev-only-payment-webhook-secret-0123456789',
    ),
    /** fake = in-memory (dev/test); expo = Expo push service (no secret). */
    PUSH_PROVIDER: z.enum(['fake', 'expo']).default('fake'),
    /** 32 bytes, base64. Encrypts CPF and other sensitive fields (AES-256-GCM). */
    DATA_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes encoded as base64')
      .default('ZGV2LW9ubHkta2V5LWNoYW5nZS1tZS0zMmJ5dGVzISE='),
    /** Keyed hash for document uniqueness (separate from encryption key). */
    DOCUMENT_HASH_KEY: secret('DOCUMENT_HASH_KEY').default(
      'dev-only-document-hash-key-change-me-0123456',
    ),
    /** local = private directory on disk (dev/test). Production requires an object-storage adapter. */
    STORAGE_DRIVER: z.enum(['local']).default('local'),
    STORAGE_DIR: z.string().default('.storage'),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
    /** Test-only escape hatch so integration suites can issue many auth calls. Rejected outside NODE_ENV=test. */
    THROTTLE_DISABLED: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.THROTTLE_DISABLED && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['THROTTLE_DISABLED'],
        message: 'only allowed when NODE_ENV=test',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.DATA_ENCRYPTION_KEY === 'ZGV2LW9ubHkta2V5LWNoYW5nZS1tZS0zMmJ5dGVzISE=') {
      ctx.addIssue({
        code: 'custom',
        path: ['DATA_ENCRYPTION_KEY'],
        message: 'must be set explicitly in production',
      });
    }
    if (env.STORAGE_DRIVER === 'local') {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_DRIVER'],
        message: 'local storage is not allowed in production',
      });
    }
    for (const key of [
      'JWT_ACCESS_SECRET',
      'OTP_PEPPER',
      'DOCUMENT_HASH_KEY',
      'PAYMENT_WEBHOOK_SECRET',
    ] as const) {
      if (env[key].startsWith('dev-only')) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'must be set explicitly in production',
        });
      }
    }
    if (env.SMS_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'fake SMS provider is not allowed in production',
      });
    }
    if (env.PAYMENT_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'fake payment provider is not allowed in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
