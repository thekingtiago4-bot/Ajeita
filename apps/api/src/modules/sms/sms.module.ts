import { Global, Module } from '@nestjs/common';
import { FakeSmsProvider, SMS_PROVIDER } from './sms.provider.js';

@Global()
@Module({
  providers: [FakeSmsProvider, { provide: SMS_PROVIDER, useExisting: FakeSmsProvider }],
  exports: [SMS_PROVIDER, FakeSmsProvider],
})
export class SmsModule {}
