import { Logger } from '@nestjs/common';
import { type OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { type Server, type Socket } from 'socket.io';
import { TokenService } from '../auth/token.service.js';

export const userRoom = (userId: string) => `user:${userId}`;

/**
 * Realtime channel (namespace /rt). Clients authenticate with the same access JWT
 * (`auth: { token }` in the handshake) and join a private room per user. The server only
 * pushes small "something changed" events; data is always re-read through the REST API,
 * so authorization stays in one place.
 */
@WebSocketGateway({
  namespace: '/rt',
  cors: {
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:8081')
      .split(',')
      .map((s) => s.trim()),
  },
})
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger('RealtimeGateway');
  @WebSocketServer() server!: Server;

  constructor(private readonly tokens: TokenService) {}

  async handleConnection(client: Socket): Promise<void> {
    const auth = client.handshake.auth as { token?: unknown } | undefined;
    const user = typeof auth?.token === 'string' ? this.tokens.verifyAccess(auth.token) : null;
    if (!user) {
      client.emit('error', { code: 'AUTH_REQUIRED' });
      client.disconnect(true);
      return;
    }
    await client.join(userRoom(user.id));
    client.data = { userId: user.id };
  }

  emitToUser(
    userId: string,
    event: RealtimeEvent['type'],
    payload: Omit<RealtimeEvent, 'type'>,
  ): void {
    try {
      this.server?.to(userRoom(userId)).emit(event, payload);
    } catch (e) {
      this.logger.warn(`emit failed: ${e instanceof Error ? e.name : 'unknown'}`);
    }
  }
}

/** Events are hints to refetch; they never carry more than ids and a type. */
export type RealtimeEvent =
  | { type: 'notification'; id: string }
  | { type: 'message'; conversationId: string }
  | { type: 'booking.updated'; bookingId: string }
  | { type: 'request.updated'; requestId: string }
  | { type: 'opportunity.new'; requestId: string }
  | { type: 'dispatch.offer'; requestId: string }
  | { type: 'booking.location'; bookingId: string }
  | { type: 'recurring.updated'; planId: string };
