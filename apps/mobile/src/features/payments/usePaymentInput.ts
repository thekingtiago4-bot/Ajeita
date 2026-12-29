import { fakeTokenizeCard, type PaymentMethodInput } from '@ajeita/shared';
import { useState } from 'react';

/**
 * Card data lives only in this component state and is turned into a token on the device; the
 * number never goes to our API (DEC-032/038). Until the provider contract (Sprint 8 part 3) the
 * tokenizer is the sandbox one, which accepts test cards only.
 */
export const SANDBOX_PAYMENTS = true;

export const digitsOnly = (v: string) => v.replace(/\D/g, '');
export const formatCardNumber = (v: string) =>
  digitsOnly(v)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
export const formatExpiry = (v: string) => {
  const d = digitsOnly(v).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

/** `onChange` runs when the client switches Pix ↔ card (e.g. to clear a previous decline). */
export function usePaymentInput(opts: { onChange?: () => void } = {}) {
  const [method, setMethod] = useState<'PIX' | 'CARD'>('PIX');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [cardError, setCardError] = useState<string | null>(null);

  /** Pix needs nothing; card → token (or a message saying what to fix). */
  function build(): PaymentMethodInput | null {
    if (method === 'PIX') return { method: 'PIX' };
    const [mm, yy] = expiry.split('/');
    const res = fakeTokenizeCard(
      { number, expMonth: Number(mm), expYear: Number(yy), cvc: digitsOnly(cvc) },
      new Date(),
    );
    if (!res.ok) {
      setCardError(res.message);
      return null;
    }
    setCardError(null);
    return { method: 'CARD', cardToken: res.token };
  }

  return {
    method,
    setMethod: (m: 'PIX' | 'CARD') => {
      setMethod(m);
      setCardError(null);
      opts.onChange?.();
    },
    number,
    setNumber: (v: string) => setNumber(formatCardNumber(v)),
    expiry,
    setExpiry: (v: string) => setExpiry(formatExpiry(v)),
    cvc,
    setCvc: (v: string) => setCvc(digitsOnly(v).slice(0, 4)),
    cardError,
    /** Card fields filled enough to try. */
    ready:
      method === 'PIX' ||
      (digitsOnly(number).length >= 13 && expiry.length === 5 && cvc.length >= 3),
    build,
  };
}
export type PaymentInputState = ReturnType<typeof usePaymentInput>;
