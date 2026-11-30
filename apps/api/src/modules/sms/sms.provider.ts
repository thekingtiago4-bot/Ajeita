import { Injectable, Logger } from '@nestjs/common';
import { maskPhoneForLog } from '@ajeita/shared';

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<void>;
}

/**
 * Dev/test SMS provider: keeps messages in memory and logs the code locally.
 * Rejected in production by env validation (config/env.ts).
 */
@Injectable()
export class FakeSmsProvider implements SmsProvider {
  private readonly logger = new Logger('FakeSmsProvider');
  readonly sent: Array<{ phone: string; code: string; at: Date }> = [];

  sendOtp(phone: string, code: string): Promise<void> {
    this.sent.push({ phone, code, at: new Date() });
    this.logger.log(`OTP for ${maskPhoneForLog(phone)}: ${code} (fake provider — dev only)`);
    return Promise.resolve();
  }

  lastCodeFor(phone: string): string | undefined {
    return [...this.sent].reverse().find((m) => m.phone === phone)?.code;
  }
}
