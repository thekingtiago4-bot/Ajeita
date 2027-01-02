import {
  type CardBrand,
  type PaymentFailureCode,
  type PaymentWebhook,
  type PixKeyType,
} from '@ajeita/shared';

/**
 * What the platform needs from a certified payment provider (DEC-032/038). Our money logic
 * (escrow, split, ledger, refunds) lives in PaymentsService; adapters only talk to the provider.
 * Calls must be idempotent per `idempotencyKey` (retries never charge twice).
 */
export interface PaymentProvider {
  readonly name: string;
  /** True for the simulated provider: the app shows "Ambiente de testes". */
  readonly sandbox: boolean;
  createPix(input: {
    amountCents: number;
    idempotencyKey: string;
    description: string;
    expiresAt: Date;
  }): Promise<{ providerPaymentId: string; copyPaste: string; expiresAt: Date }>;
  /** Charges a card token produced on the device by the provider SDK (never a card number). */
  chargeCard(input: {
    amountCents: number;
    idempotencyKey: string;
    cardToken: string;
    description: string;
  }): Promise<
    | { status: 'CAPTURED'; providerPaymentId: string; brand: CardBrand; last4: string }
    | {
        status: 'FAILED';
        providerPaymentId: string | null;
        failure: Exclude<PaymentFailureCode, 'PIX_EXPIRED'>;
        brand: CardBrand | null;
        last4: string | null;
      }
  >;
  refund(input: {
    providerPaymentId: string;
    amountCents: number;
    idempotencyKey: string;
  }): Promise<void>;
  /** Turns a one-time card token into a reusable card reference (DEC-039). Null → not a valid card. */
  saveCard(input: {
    cardToken: string;
    customerRef: string;
  }): Promise<{ providerCardId: string; brand: CardBrand; last4: string } | null>;
  /** Registers where a professional receives payouts; the Pix key stays with the provider. */
  createRecipient(input: {
    professionalRef: string;
    holderName: string;
    pixKeyType: PixKeyType;
    pixKey: string;
  }): Promise<{ providerRecipientId: string }>;
  /** Sends money to a recipient. PAID now, or PROCESSING until a later webhook. */
  payout(input: {
    providerRecipientId: string;
    amountCents: number;
    idempotencyKey: string;
  }): Promise<{ providerPayoutId: string; status: 'PAID' | 'PROCESSING' }>;
  /** Verifies the signature and parses the body; throws on anything suspicious. */
  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentWebhook;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
