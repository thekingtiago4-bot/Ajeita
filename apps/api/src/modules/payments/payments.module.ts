import { Global, Module } from '@nestjs/common';
import { CardsService } from './cards.service.js';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { LedgerService } from './ledger.service.js';
import { PAYMENT_PROVIDER } from './payment.provider.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PayoutsService } from './payouts.service.js';
import { WalletController } from './wallet.controller.js';

@Global()
@Module({
  controllers: [PaymentsController, WalletController],
  providers: [
    FakePaymentProvider,
    { provide: PAYMENT_PROVIDER, useExisting: FakePaymentProvider },
    LedgerService,
    CardsService,
    PaymentsService,
    PayoutsService,
  ],
  exports: [PaymentsService, PayoutsService, CardsService, LedgerService, FakePaymentProvider],
})
export class PaymentsModule {}
