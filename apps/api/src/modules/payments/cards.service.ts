import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type CardBrand, type SavedCardDto } from '@ajeita/shared';
import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment.provider.js';

const MAX_CARDS = 5;
const notFound = () =>
  new AppError('CARD_NOT_FOUND', 'Cartão não encontrado.', HttpStatus.NOT_FOUND);

/** Saved cards (DEC-039): the provider keeps the card; we keep its reference, brand, last 4 and expiry. */
@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  private dto(c: {
    id: string;
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
    createdAt: Date;
  }): SavedCardDto {
    return {
      id: c.id,
      brand: c.brand as CardBrand,
      last4: c.last4,
      expMonth: c.expMonth,
      expYear: c.expYear,
      createdAt: c.createdAt.toISOString(),
    };
  }

  async list(userId: string): Promise<SavedCardDto[]> {
    const rows = await this.prisma.db.savedCard.findMany({
      where: { userId, provider: this.provider.name },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.dto(r));
  }

  async save(
    userId: string,
    input: { cardToken: string; expMonth: number; expYear: number },
  ): Promise<SavedCardDto> {
    const card = await this.provider.saveCard({ cardToken: input.cardToken, customerRef: userId });
    if (!card)
      throw new AppError(
        'CARD_INVALID',
        'Não foi possível salvar este cartão.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    const count = await this.prisma.db.savedCard.count({ where: { userId } });
    const existing = await this.prisma.db.savedCard.findUnique({
      where: { userId_providerCardId: { userId, providerCardId: card.providerCardId } },
    });
    if (existing) return this.dto(existing);
    if (count >= MAX_CARDS)
      throw new AppError(
        'CARD_LIMIT',
        `Você pode salvar até ${MAX_CARDS} cartões.`,
        HttpStatus.CONFLICT,
      );
    const row = await this.prisma.db.savedCard.create({
      data: {
        userId,
        provider: this.provider.name,
        providerCardId: card.providerCardId,
        brand: card.brand,
        last4: card.last4,
        expMonth: input.expMonth,
        expYear: input.expYear,
      },
    });
    return this.dto(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const res = await this.prisma.db.savedCard.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw notFound();
  }

  /** The provider reference of one of the payer's own cards (IDOR → 404). */
  async tokenFor(userId: string, id: string): Promise<string> {
    const c = await this.prisma.db.savedCard.findFirst({
      where: { id, userId, provider: this.provider.name },
    });
    if (!c) throw notFound();
    const now = new Date();
    if (
      c.expYear < now.getUTCFullYear() ||
      (c.expYear === now.getUTCFullYear() && c.expMonth < now.getUTCMonth() + 1)
    )
      throw new AppError(
        'CARD_EXPIRED',
        'Este cartão venceu. Use outro cartão ou pague com Pix.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    return c.providerCardId;
  }
}
