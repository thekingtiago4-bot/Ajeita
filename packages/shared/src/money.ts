/** All money is integer cents (BRL). See DEC-006. */
export type Cents = number;

export function assertCents(value: number, label = 'amount'): asserts value is Cents {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of cents, got ${value}`);
  }
}

/** Percentage expressed in basis points (1500 = 15%). Rounds half-up to the cent. */
export function applyBps(amount: Cents, bps: number): Cents {
  assertCents(amount);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new RangeError(`invalid bps ${bps}`);
  return Math.floor((amount * bps + 5_000) / 10_000);
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlRound = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** "R$ 180" when whole reais, "R$ 189,90" otherwise. Uses a regular space after R$. */
export function formatBRL(amount: Cents): string {
  assertCents(amount);
  const fmt = amount % 100 === 0 ? brlRound : brl;
  return fmt.format(amount / 100).replace(/[\u00A0\u202F]/g, ' ');
}

export function formatBRLRange(min: Cents, max: Cents): string {
  return min === max ? formatBRL(min) : `${formatBRL(min)}–${formatBRL(max).replace('R$ ', '')}`;
}

/**
 * Currency field typed as digits that fill from the cents side ("12000" → "R$ 120,00").
 * Returns integer cents — never a float (DEC-006).
 */
export function centsFromDigits(input: string): Cents {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
  return digits ? Number(digits) : 0;
}

export function formatCentsInput(cents: Cents): string {
  return brl.format(cents / 100).replace(/[\u00A0\u202F]/g, ' ');
}
