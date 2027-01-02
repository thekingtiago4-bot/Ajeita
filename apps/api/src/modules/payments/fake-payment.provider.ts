import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { fakeCardOutcome, type PaymentWebhook, paymentWebhookSchema } from '@ajeita/shared';
import { ENV, type Env } from '../../config/env.js';
import { type PaymentProvider } from './payment.provider.js';

export const SIGNATURE_HEADER = 'x-ajeita-signature';
/** Webhooks older (or newer) than this are refused — limits replay of a captured request. */
const TOLERANCE_SEC = 300;

/**
 * Simulated provider for dev, tests and the demo (DEC-038). Deterministic per idempotency key,
 * card outcome decided by the test token, webhooks signed with HMAC-SHA256 exactly as the real
 * adapter will verify them. Refused in production by the env schema.
 */
@Injectable()
export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake';
  readonly sandbox = true;
  /** Refunds made, for tests and logs. */
  readonly refunds: Array<{
    providerPaymentId: string;
    amountCents: number;
    idempotencyKey: string;
  }> = [];

  constructor(@Inject(ENV) private readonly env: Env) {}

  private idFor(prefix: string, key: string): string {
    return `${prefix}_${createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
  }

  createPix(input: { amountCents: number; idempotencyKey: string; expiresAt: Date }) {
    const providerPaymentId = this.idFor('fake_pix', input.idempotencyKey);
    const amount = (input.amountCents / 100).toFixed(2);
    const copyPaste =
      `00020126580014br.gov.bcb.pix0136${providerPaymentId.slice(-24)}-sandbox` +
      `52040000530398654${String(amount.length).padStart(2, '0')}${amount}` +
      '5802BR5914AJEITA SANDBOX6009SAO PAULO62070503***6304' +
      createHash('sha256').update(providerPaymentId).digest('hex').slice(0, 4).toUpperCase();
    return Promise.resolve({ providerPaymentId, copyPaste, expiresAt: input.expiresAt });
  }

  chargeCard(input: { amountCents: number; idempotencyKey: string; cardToken: string }) {
    const card = fakeCardOutcome(input.cardToken);
    const providerPaymentId = this.idFor('fake_card', input.idempotencyKey);
    if (!card)
      return Promise.resolve({
        status: 'FAILED' as const,
        providerPaymentId: null,
        failure: 'CARD_DECLINED' as const,
        brand: null,
        last4: null,
      });
    if (card.outcome === 'approved')
      return Promise.resolve({
        status: 'CAPTURED' as const,
        providerPaymentId,
        brand: card.brand,
        last4: card.last4,
      });
    return Promise.resolve({
      status: 'FAILED' as const,
      providerPaymentId,
      failure:
        card.outcome === 'insufficient'
          ? ('INSUFFICIENT_FUNDS' as const)
          : ('CARD_DECLINED' as const),
      brand: card.brand,
      last4: card.last4,
    });
  }

  readonly payouts: Array<{
    providerRecipientId: string;
    amountCents: number;
    idempotencyKey: string;
  }> = [];
  /** Tests flip this to make the next payouts fail at the provider. */
  failPayouts = false;

  saveCard(input: { cardToken: string; customerRef: string }) {
    const card = fakeCardOutcome(input.cardToken);
    // The sandbox token is already reusable; a real provider returns its own card id.
    return Promise.resolve(
      card ? { providerCardId: input.cardToken, brand: card.brand, last4: card.last4 } : null,
    );
  }

  createRecipient(input: { professionalRef: string; pixKey: string }) {
    const id = createHash('sha256')
      .update(`${input.professionalRef}:${input.pixKey}`)
      .digest('hex')
      .slice(0, 24);
    return Promise.resolve({ providerRecipientId: `fake_rcp_${id}` });
  }

  payout(input: { providerRecipientId: string; amountCents: number; idempotencyKey: string }) {
    if (this.failPayouts) return Promise.reject(new Error('sandbox payout failure'));
    if (!this.payouts.some((p) => p.idempotencyKey === input.idempotencyKey))
      this.payouts.push(input);
    const id = createHash('sha256').update(input.idempotencyKey).digest('hex').slice(0, 24);
    return Promise.resolve({ providerPayoutId: `fake_po_${id}`, status: 'PAID' as const });
  }

  refund(input: { providerPaymentId: string; amountCents: number; idempotencyKey: string }) {
    if (!this.refunds.some((r) => r.idempotencyKey === input.idempotencyKey))
      this.refunds.push(input);
    return Promise.resolve();
  }

  /** Builds a signed webhook the way the provider would send it (sandbox "pay this Pix" button, tests). */
  signedWebhook(
    type: PaymentWebhook['type'],
    data: PaymentWebhook['data'],
    at = new Date(),
  ): { body: Buffer; headers: Record<string, string> } {
    const body = Buffer.from(
      JSON.stringify({ id: `evt_${randomUUID()}`, type, createdAt: at.toISOString(), data }),
    );
    return {
      body,
      headers: { [SIGNATURE_HEADER]: this.sign(body, Math.floor(at.getTime() / 1000)) },
    };
  }

  sign(body: Buffer, ts: number): string {
    const mac = createHmac('sha256', this.env.PAYMENT_WEBHOOK_SECRET)
      .update(`${ts}.`)
      .update(body)
      .digest('hex');
    return `t=${ts},v1=${mac}`;
  }

  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentWebhook {
    const header = headers[SIGNATURE_HEADER];
    const sig = typeof header === 'string' ? header : '';
    const m = /^t=(\d{9,12}),v1=([0-9a-f]{64})$/.exec(sig);
    if (!m) throw new Error('missing or malformed signature');
    const ts = Number(m[1]);
    if (Math.abs(Date.now() / 1000 - ts) > TOLERANCE_SEC) throw new Error('stale signature');
    const expected = Buffer.from(this.sign(rawBody, ts).slice(-64), 'hex');
    const given = Buffer.from(m[2]!, 'hex');
    if (!timingSafeEqual(expected, given)) throw new Error('bad signature');
    return paymentWebhookSchema.parse(JSON.parse(rawBody.toString('utf8')));
  }
}
