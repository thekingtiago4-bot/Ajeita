import { type CardBrand, type PayoutStatus } from '@ajeita/shared';

export const BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
};

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  PROCESSING: 'Em processamento',
  PAID: 'Pago',
  FAILED: 'Não concluído',
};
