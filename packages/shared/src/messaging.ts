import { z } from 'zod';
import { formatBRL } from './money.js';

// ───── Chat ─────

export const MAX_MESSAGE_LENGTH = 1000;

export const sendMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Escreva uma mensagem.')
    .max(MAX_MESSAGE_LENGTH, `Máximo de ${MAX_MESSAGE_LENGTH} caracteres.`),
});
export type SendMessageInput = z.input<typeof sendMessageSchema>;

export interface MessageDto {
  id: string;
  conversationId: string;
  /** null for system messages. */
  senderRole: 'CLIENT' | 'PROFESSIONAL' | null;
  mine: boolean;
  kind: 'TEXT' | 'SYSTEM';
  body: string;
  /** True when contact details were hidden (PRODUCT §4.6). */
  masked: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface ConversationDto {
  id: string;
  viewerRole: 'CLIENT' | 'PROFESSIONAL';
  counterpart: { name: string; avatarUrl: string | null; verified: boolean };
  subject: {
    title: string;
    categoryIcon: string;
    requestId: string | null;
    bookingId: string | null;
  };
  /** Contacts are masked until a paid booking exists between the two (anti-disintermediation). */
  contactsUnlocked: boolean;
  lastMessage: Pick<MessageDto, 'body' | 'createdAt' | 'mine'> | null;
  unreadCount: number;
  updatedAt: string;
}

export interface MessagePageDto {
  items: MessageDto[];
  /** Pass as ?before= to load older messages. */
  nextCursor: string | null;
}

// ───── Notifications ─────

export const NOTIFICATION_TYPES = [
  'REQUEST_NEW_OPPORTUNITY',
  'PROPOSAL_RECEIVED',
  'PROPOSAL_ACCEPTED',
  'BOOKING_PAID',
  'BOOKING_EN_ROUTE',
  'BOOKING_IN_PROGRESS',
  'BOOKING_AWAITING_CONFIRMATION',
  'BOOKING_COMPLETED',
  'BOOKING_CANCELLED',
  'MESSAGE_RECEIVED',
  'URGENT_OFFER',
  'URGENT_ASSIGNED',
  'URGENT_NO_PROFESSIONAL',
  'PRICE_APPROVAL_REQUESTED',
  'PRICE_APPROVAL_ANSWERED',
  'RECURRING_PLAN_CREATED',
  'RECURRING_OCCURRENCE_CREATED',
  'RECURRING_DATE_UNAVAILABLE',
  'RECURRING_PLAN_CHANGED',
  'STAGE_PAID',
  'STAGE_DELIVERED',
  'STAGE_DISPUTED',
  'CHANGE_ORDER_PROPOSED',
  'CHANGE_ORDER_ANSWERED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Deep link target inside the app. */
export type NotificationLink =
  | { screen: 'request'; id: string }
  | { screen: 'booking'; id: string }
  | { screen: 'opportunity'; id: string }
  | { screen: 'conversation'; id: string }
  | { screen: 'urgent'; id: string }
  | { screen: 'agenda' }
  | { screen: 'recurring'; id: string }
  | { screen: 'category'; slug: string };

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: NotificationLink | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListDto {
  items: NotificationDto[];
  unreadCount: number;
}

export const markNotificationsReadSchema = z.object({ ids: z.array(z.uuid()).max(100).optional() });

export const registerDeviceSchema = z.object({
  token: z
    .string()
    .regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/, 'Token de push inválido.'),
  platform: z.enum(['android', 'ios', 'web']),
});

type CopyInput =
  | { type: 'REQUEST_NEW_OPPORTUNITY'; category: string; district: string | null }
  | { type: 'PROPOSAL_RECEIVED'; proName: string; priceCents: number; title: string }
  | { type: 'PROPOSAL_ACCEPTED'; clientName: string; title: string }
  | { type: 'BOOKING_PAID'; clientName: string; when: string }
  | { type: 'BOOKING_EN_ROUTE'; proName: string }
  | { type: 'BOOKING_IN_PROGRESS'; proName: string }
  | { type: 'BOOKING_AWAITING_CONFIRMATION'; proName: string }
  | { type: 'BOOKING_COMPLETED'; netCents: number }
  | { type: 'BOOKING_CANCELLED'; by: 'cliente' | 'profissional'; title: string }
  | { type: 'MESSAGE_RECEIVED'; from: string; preview: string }
  | { type: 'URGENT_OFFER'; category: string; distanceKm: number; netCents: number }
  | { type: 'URGENT_ASSIGNED'; proName: string; etaMin: number }
  | { type: 'URGENT_NO_PROFESSIONAL'; category: string }
  | { type: 'PRICE_APPROVAL_REQUESTED'; proName: string; priceCents: number; capCents: number }
  | { type: 'PRICE_APPROVAL_ANSWERED'; approved: boolean; priceCents: number }
  | { type: 'RECURRING_PLAN_CREATED'; clientName: string; label: string }
  | { type: 'RECURRING_OCCURRENCE_CREATED'; title: string; when: string }
  | {
      type: 'RECURRING_DATE_UNAVAILABLE';
      proName: string;
      when: string;
      reason: 'declined' | 'busy';
    }
  | {
      type: 'RECURRING_PLAN_CHANGED';
      by: 'cliente' | 'profissional';
      change: 'PAUSED' | 'RESUMED' | 'CANCELLED';
      title: string;
    }
  | { type: 'STAGE_PAID'; clientName: string; stage: string; all: boolean }
  | { type: 'STAGE_DELIVERED'; proName: string; stage: string }
  | { type: 'STAGE_DISPUTED'; clientName: string; stage: string }
  | { type: 'CHANGE_ORDER_PROPOSED'; proName: string; deltaCents: number; extraDays: number }
  | { type: 'CHANGE_ORDER_ANSWERED'; clientName: string; approved: boolean };

/** Single source of truth for notification copy (pt-BR), shared by push and the in-app center. */
export function notificationCopy(input: CopyInput): { title: string; body: string } {
  switch (input.type) {
    case 'REQUEST_NEW_OPPORTUNITY':
      return {
        title: `Novo pedido: ${input.category}`,
        body: input.district
          ? `Um cliente em ${input.district} quer orçamentos.`
          : 'Um cliente perto de você quer orçamentos.',
      };
    case 'PROPOSAL_RECEIVED':
      return {
        title: `Nova proposta: ${formatBRL(input.priceCents)}`,
        body: `${input.proName} respondeu ao pedido “${input.title}”.`,
      };
    case 'PROPOSAL_ACCEPTED':
      return {
        title: 'Você foi contratado!',
        body: `${input.clientName} aceitou sua proposta para “${input.title}”. Aguarde o pagamento.`,
      };
    case 'BOOKING_PAID':
      return {
        title: 'Pagamento confirmado',
        body: `${input.clientName} pagou o serviço de ${input.when}. O endereço já está liberado.`,
      };
    case 'BOOKING_EN_ROUTE':
      return { title: `${input.proName} está a caminho`, body: 'Acompanhe pelo app.' };
    case 'BOOKING_IN_PROGRESS':
      return { title: 'Serviço iniciado', body: `${input.proName} começou o serviço.` };
    case 'BOOKING_AWAITING_CONFIRMATION':
      return {
        title: 'Serviço finalizado',
        body: `${input.proName} concluiu. Confirme se ficou tudo certo.`,
      };
    case 'BOOKING_COMPLETED':
      return {
        title: 'Serviço confirmado pelo cliente',
        body: `${formatBRL(input.netCents)} serão repassados para você.`,
      };
    case 'BOOKING_CANCELLED':
      return { title: 'Agendamento cancelado', body: `O ${input.by} cancelou “${input.title}”.` };
    case 'URGENT_OFFER':
      return {
        title: `Chamado urgente: ${input.category}`,
        body: `A ${String(input.distanceKm).replace('.', ',')} km de você · você recebe ${formatBRL(input.netCents)}. Aceite rápido!`,
      };
    case 'URGENT_ASSIGNED':
      return {
        title: `${input.proName} aceitou seu chamado`,
        body: `Chega em cerca de ${input.etaMin} min. Acompanhe pelo app.`,
      };
    case 'URGENT_NO_PROFESSIONAL':
      return {
        title: 'Nenhum profissional disponível agora',
        body: `Não encontramos ${input.category.toLowerCase()} por perto. Nada foi cobrado.`,
      };
    case 'PRICE_APPROVAL_REQUESTED':
      return {
        title: 'Aprovar novo valor?',
        body: `${input.proName} pediu ${formatBRL(input.priceCents)} (máximo combinado: ${formatBRL(input.capCents)}). Toque para aprovar ou recusar.`,
      };
    case 'PRICE_APPROVAL_ANSWERED':
      return input.approved
        ? {
            title: 'Novo valor aprovado',
            body: `O cliente aprovou ${formatBRL(input.priceCents)}.`,
          }
        : {
            title: 'Novo valor recusado',
            body: `O cliente manteve o máximo combinado: ${formatBRL(input.priceCents)}.`,
          };
    case 'RECURRING_PLAN_CREATED':
      return {
        title: 'Novo cliente fixo',
        body: `${input.clientName} transformou o atendimento em plano: ${input.label.toLowerCase()}.`,
      };
    case 'RECURRING_OCCURRENCE_CREATED':
      return {
        title: 'Próxima data do seu plano',
        body: `“${input.title}” em ${input.when}. Pague pelo app para confirmar.`,
      };
    case 'RECURRING_DATE_UNAVAILABLE':
      return {
        title: `${input.proName} não pode em ${input.when}`,
        body:
          input.reason === 'declined'
            ? 'Seu plano continua. Veja outros profissionais avaliados só para essa data.'
            : 'Já havia outro compromisso nesse horário. Seu plano continua; veja outros profissionais para essa data.',
      };
    case 'RECURRING_PLAN_CHANGED': {
      const what =
        input.change === 'PAUSED' ? 'pausou' : input.change === 'RESUMED' ? 'retomou' : 'encerrou';
      return { title: 'Plano atualizado', body: `O ${input.by} ${what} o plano “${input.title}”.` };
    }
    case 'STAGE_PAID':
      return {
        title: input.all ? 'Serviço pago' : `Etapa paga: ${input.stage}`,
        body: `${input.clientName} pagou${input.all ? ' as etapas' : ''}. O valor fica retido e é liberado quando cada etapa for confirmada.`,
      };
    case 'STAGE_DELIVERED':
      return {
        title: `Etapa entregue: ${input.stage}`,
        body: `${input.proName} concluiu esta etapa. Confirme para liberar o pagamento ou conteste em até 48 h.`,
      };
    case 'STAGE_DISPUTED':
      return {
        title: `Etapa contestada: ${input.stage}`,
        body: `${input.clientName} contestou esta etapa. O suporte vai analisar; o restante do serviço continua.`,
      };
    case 'CHANGE_ORDER_PROPOSED': {
      const value =
        input.deltaCents > 0
          ? `+${formatBRL(input.deltaCents)}`
          : `−${formatBRL(-input.deltaCents)}`;
      const days =
        input.extraDays > 0
          ? ` e +${input.extraDays} ${input.extraDays === 1 ? 'dia' : 'dias'}`
          : '';
      return {
        title: 'Aditivo para aprovar',
        body: `${input.proName} propôs uma mudança: ${value}${days}. Nada muda sem a sua aprovação.`,
      };
    }
    case 'CHANGE_ORDER_ANSWERED':
      return {
        title: input.approved ? 'Aditivo aprovado' : 'Aditivo recusado',
        body: input.approved
          ? `${input.clientName} aprovou a mudança.`
          : `${input.clientName} recusou a mudança. O combinado continua o mesmo.`,
      };
    case 'MESSAGE_RECEIVED': {
      const preview = input.preview.length > 80 ? `${input.preview.slice(0, 79)}…` : input.preview;
      return { title: input.from, body: preview };
    }
  }
}

// ───── Display helpers ─────

const SP_OFFSET_MS = 3 * 60 * 60 * 1000; // São Paulo has no DST since 2019 (DEC-026)
const pad = (n: number) => String(n).padStart(2, '0');

/** Compact timestamp for chat lists (São Paulo): "14:05" today, "ontem", else "03/12". */
export function formatChatTime(iso: string, now: Date = new Date()): string {
  const d = new Date(new Date(iso).getTime() - SP_OFFSET_MS);
  const n = new Date(now.getTime() - SP_OFFSET_MS);
  const day = (x: Date) => Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  const diffDays = Math.round((day(n) - day(d)) / 86_400_000);
  if (diffDays <= 0) return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  if (diffDays === 1) return 'ontem';
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
}
