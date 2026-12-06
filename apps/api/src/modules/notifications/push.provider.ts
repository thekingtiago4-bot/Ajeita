import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushMessage {
  to: string[];
  title: string;
  body: string;
  data: Record<string, unknown>;
}

export interface PushProvider {
  send(message: PushMessage): Promise<void>;
}

/** Dev/test: records pushes in memory. */
@Injectable()
export class FakePushProvider implements PushProvider {
  readonly sent: PushMessage[] = [];
  send(message: PushMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
}

/**
 * Expo push service (no secret required; optional access token later). Only device tokens and the
 * already-public notification copy leave our servers — never addresses, documents or raw messages.
 */
@Injectable()
export class ExpoPushProvider implements PushProvider {
  private readonly logger = new Logger('ExpoPushProvider');
  constructor(@Inject(ENV) private readonly env: Env) {}

  async send(m: PushMessage): Promise<void> {
    if (m.to.length === 0) return;
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        m.to.map((to) => ({
          to,
          title: m.title,
          body: m.body,
          data: m.data,
          sound: 'default',
          channelId: 'default',
        })),
      ),
    });
    if (!res.ok) this.logger.warn(`Expo push failed with HTTP ${res.status}`);
    void this.env;
  }
}
