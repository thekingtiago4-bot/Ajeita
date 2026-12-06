import {
  type ConversationDto,
  formatBRL,
  formatSaoPaulo,
  maskContactInfo,
  type MessageDto,
  notificationCopy,
  type NotificationDto,
  type NotificationLink,
} from '@ajeita/shared';

/**
 * Chat and notification center for the public demo (DEC-030): same DTOs as the real API,
 * contact masking from @ajeita/shared, and the fictional counterpart answers a few seconds later.
 */
interface Msg {
  id: string;
  mine: boolean;
  role: 'CLIENT' | 'PROFESSIONAL' | null;
  kind: 'TEXT' | 'SYSTEM';
  body: string;
  masked: boolean;
  at: number; // visible from this moment (lets replies "arrive" later)
  readAt: number | null;
}
export interface DemoConv {
  id: string;
  viewerRole: 'CLIENT' | 'PROFESSIONAL';
  counterpart: string;
  title: string;
  categoryIcon: string;
  requestId: string | null;
  bookingId: string | null;
  unlocked: () => boolean;
  createdAt: number;
  messages: Msg[];
}

const REPLIES = {
  CLIENT: [
    'Combinado! Qualquer dúvida é só chamar por aqui.',
    'Perfeito. Levo o material e chego no horário.',
    'Pode deixar, vou caprichar.',
  ],
  PROFESSIONAL: [
    'Ótimo, obrigado! Fico no aguardo.',
    'Combinado. A portaria já vai estar avisada.',
    'Perfeito, até lá!',
  ],
};

export function createDemoChat(now: () => number) {
  const iso = (ms: number) => new Date(ms).toISOString();
  const convs = new Map<string, DemoConv>();
  const notes: Array<NotificationDto & { at: number }> = [];
  let seq = 0;
  const id = (p: string) => `${p}-${(++seq).toString(36)}`;

  function notify(
    copy: Parameters<typeof notificationCopy>[0],
    link: NotificationLink | null,
    at = now(),
  ) {
    const { title, body } = notificationCopy(copy);
    notes.unshift({
      id: id('ntf'),
      type: copy.type,
      title,
      body,
      link,
      readAt: null,
      createdAt: iso(at),
      at,
    });
  }

  function ensure(c: Omit<DemoConv, 'messages' | 'createdAt'> & { createdAt?: number }): DemoConv {
    const found = convs.get(c.id);
    if (found) return found;
    const conv: DemoConv = { ...c, createdAt: c.createdAt ?? now(), messages: [] };
    convs.set(c.id, conv);
    return conv;
  }

  function system(conv: DemoConv, body: string, at = now()) {
    conv.messages.push({
      id: id('msg'),
      mine: false,
      role: null,
      kind: 'SYSTEM',
      body,
      masked: false,
      at,
      readAt: null,
    });
  }

  /** A message from the fictional counterpart (unread until the user opens the chat). */
  function incoming(conv: DemoConv, body: string, at = now(), notifyToo = true) {
    const other = conv.viewerRole === 'CLIENT' ? 'PROFESSIONAL' : 'CLIENT';
    conv.messages.push({
      id: id('msg'),
      mine: false,
      role: other,
      kind: 'TEXT',
      body,
      masked: false,
      at,
      readAt: null,
    });
    if (notifyToo)
      notify(
        { type: 'MESSAGE_RECEIVED', from: conv.counterpart, preview: body },
        { screen: 'conversation', id: conv.id },
        at,
      );
  }

  function proposalNote(conv: DemoConv, priceCents: number, startIso: string, at = now()) {
    system(conv, `Proposta enviada: ${formatBRL(priceCents)} · ${formatSaoPaulo(startIso)}`, at);
  }

  const visible = (c: DemoConv) => c.messages.filter((m) => m.at <= now());

  function messageDto(c: DemoConv, m: Msg): MessageDto {
    return {
      id: m.id,
      conversationId: c.id,
      senderRole: m.role,
      mine: m.mine,
      kind: m.kind,
      body: m.body,
      masked: m.masked,
      createdAt: iso(m.at),
      readAt: m.readAt ? iso(m.readAt) : null,
    };
  }

  function conversationDto(c: DemoConv): ConversationDto {
    const msgs = visible(c);
    const last = msgs[msgs.length - 1];
    return {
      id: c.id,
      viewerRole: c.viewerRole,
      counterpart: { name: c.counterpart, avatarUrl: null, verified: c.viewerRole === 'CLIENT' },
      subject: {
        title: c.title,
        categoryIcon: c.categoryIcon,
        requestId: c.requestId,
        bookingId: c.bookingId,
      },
      contactsUnlocked: c.unlocked(),
      lastMessage: last ? { body: last.body, createdAt: iso(last.at), mine: last.mine } : null,
      unreadCount: msgs.filter((m) => !m.mine && m.kind === 'TEXT' && !m.readAt).length,
      updatedAt: iso(last?.at ?? c.createdAt),
    };
  }

  return {
    convs,
    notify,
    ensure,
    system,
    incoming,
    proposalNote,
    list: (): ConversationDto[] =>
      [...convs.values()]
        .map(conversationDto)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    get: (cid: string) => {
      const c = convs.get(cid);
      return c ? conversationDto(c) : null;
    },
    messages: (cid: string) => {
      const c = convs.get(cid);
      return c ? { items: visible(c).map((m) => messageDto(c, m)), nextCursor: null } : null;
    },
    send: (cid: string, raw: string): MessageDto | null => {
      const c = convs.get(cid);
      if (!c) return null;
      const { text, masked } = c.unlocked() ? { text: raw, masked: false } : maskContactInfo(raw);
      const m: Msg = {
        id: id('msg'),
        mine: true,
        role: c.viewerRole,
        kind: 'TEXT',
        body: text,
        masked,
        at: now(),
        readAt: null,
      };
      c.messages.push(m);
      const pool = REPLIES[c.viewerRole];
      const mineCount = c.messages.filter((x) => x.mine).length;
      incoming(c, pool[(mineCount - 1) % pool.length] ?? pool[0] ?? '', now() + 3000);
      return messageDto(c, m);
    },
    markRead: (cid: string) => {
      const c = convs.get(cid);
      if (!c) return false;
      const t = now();
      for (const m of visible(c)) if (!m.mine && !m.readAt) m.readAt = t;
      for (const n of notes)
        if (n.link?.screen === 'conversation' && n.link.id === cid && !n.readAt && n.at <= t)
          n.readAt = iso(t);
      return true;
    },
    notifications: () => {
      const items = notes
        .filter((n) => n.at <= now())
        .sort((a, b) => b.at - a.at)
        .map(({ at: _at, ...n }) => n);
      return { items, unreadCount: items.filter((n) => !n.readAt).length };
    },
    markNotificationsRead: (ids?: string[]) => {
      const t = iso(now());
      for (const n of notes)
        if (n.at <= now() && !n.readAt && (!ids || ids.includes(n.id))) n.readAt = t;
    },
  };
}
