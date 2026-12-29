import { Global, Module } from '@nestjs/common';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { LedgerService } from './ledger.service.js';
import { PAYMENT_PROVIDER } from './payment.provider.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Global()
@Module({
  controllers: [PaymentsController],
  providers: [
    FakePaymentProvider,
    { provide: PAYMENT_PROVIDER, useExisting: FakePaymentProvider },
    LedgerService,
    PaymentsService,
  ],
  exports: [PaymentsService, LedgerService, FakePaymentProvider],
})
export class PaymentsModule {}
