import {
  type AddressDto,
  ALL_CATEGORIES,
  type AvailabilitySlotDto,
  bayesianRating,
  bookingActionsFor,
  type BookingDto,
  type BookingStatus,
  calculateCancellationFee,
  calculatePrice,
  canTransition,
  DEFAULT_FEE_POLICY,
  type MeDto,
  normalizeBrMobile,
  type OpportunityDto,
  type ProfessionalCardDto,
  type ProProfileDto,
  type ProposalDto,
  publicDistanceKm,
  type PublicProfessionalDto,
  relevanceScore,
  type ServicePackageDto,
  type ServiceRequestDto,
  formatSaoPaulo,
  DISPATCH_WAVES_KM,
  dispatchWave,
  type DispatchOfferDto,
  etaMinutes,
  haversineM,
  MIN_TRIP_M,
  classifyFinalPrice,
  canClientSkip,
  canProDecline,
  isOccurrence,
  MIN_LEAD_TIME_MS,
  occurrencesBetween,
  RECURRING_FREQUENCIES,
  RECURRING_HORIZON_DAYS,
  RECURRING_PREVIEW_COUNT,
  recurrenceLabel,
  recurringActionsFor,
  type RecurringFrequency,
  type RecurringPlanDto,
  type RecurringPlanStatus,
  TRACKING_STATUSES,
  quoteUrgent,
  requiresDestination,
  type UrgentCallDto,
} from '@ajeita/shared';
import {
  DEMO_AVAILABILITY,
  DEMO_CATEGORIES,
  DEMO_CENTER,
  DEMO_PROS,
  type DemoPro,
  distanceM,
  REVIEW_SNIPPETS,
} from './data';
import { createDemoChat } from './demoChat';

/**
 * In-browser fake of the Ajeita API for the public demo (DEC-030). Same routes and DTOs as the real
 * API, business rules from @ajeita/shared, state in memory (reload = fresh demo). Time drives the
 * story: proposals arrive seconds after a request; after payment the professional moves the job along.
 */
export const DEMO_OTP = '123456';
const S = 1000;

type Json = Record<string, unknown> | unknown[] | null;
interface Res {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}
const reply = (status: number, body: Json): Res => ({
  ok: status < 300,
  status,
  json: () => Promise.resolve(body),
});
const fail = (status: number, code: string, message: string) =>
  reply(status, { error: { code, message } });
/** Request bodies are untyped JSON: read string fields defensively. */
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;
const categoryOf = (slug: string) => ALL_CATEGORIES.find((c) => c.slug === slug);
const demoCategory = (slug: string) => {
  const c = DEMO_CATEGORIES.find((x) => x.slug === slug);
  return { slug, name: c?.name ?? slug, icon: c?.icon ?? 'Wrench' };
};
const priceFor = (slug: string, serviceCents: number) =>
  calculatePrice(serviceCents, {
    ...DEFAULT_FEE_POLICY,
    commissionBps: categoryOf(slug)?.commissionBps ?? 1500,
  });

interface Proposal {
  id: string;
  proId: string;
  priceCents: number;
  proposedStart: string;
  message: string;
  createdAt: number;
  status: ProposalDto['status'];
}
interface Request {
  id: string;
  categorySlug: string;
  title: string;
  description: string;
  preferredStart: string;
  preferredEnd: string;
  createdAt: number;
  status: ServiceRequestDto['status'];
  scheduled: Array<{ proId: string; at: number; priceCents: number; message: string }>;
  proposals: Proposal[];
  bookingId: string | null;
}
interface Booking {
  id: string;
  role: 'CLIENT' | 'PROFESSIONAL';
  pro: DemoPro | null; // null = the demo user is the professional
  clientFirstName: string;
  categorySlug: string;
  title: string;
  scheduledStart: string;
  serviceCents: number;
  status: BookingStatus;
  events: Array<{ toStatus: BookingStatus; at: string }>;
  paidAt: number | null;
  cancellationFeeCents: number | null;
  cancelledBy: BookingDto['cancelledBy'];
  createdAt: number;
  convId: string | null;
  /** Occurrence of a recurring plan (DEC-036). */
  planId?: string;
  urgent?: {
    pickupLabel: string;
    destinationLabel: string | null;
    acceptedAt: number;
    pickup: { lat: number; lng: number };
    /** Where the professional starts heading from (client story). */
    start: { lat: number; lng: number };
    capCents: number;
    finalPriceSet: boolean;
    priceChange: { proposedCents: number; reason: string; at: number } | null;
    answeredAt: number | null;
    /** Pro story: last position the demo user's phone sent. */
    lastSentAt: number | null;
  };
}
interface UrgentCall {
  id: string;
  slug: string;
  pickupLabel: string;
  destinationLabel: string | null;
  quote: UrgentCallDto['quote'];
  createdAt: number;
  status: UrgentCallDto['status'];
  bookingId: string | null;
  pro: DemoPro | null;
  acceptAt: number;
  pickup: { lat: number; lng: number };
}
interface Opportunity {
  id: string;
  categorySlug: string;
  title: string;
  description: string;
  district: string;
  clientFirstName: string;
  at: { lat: number; lng: number };
  createdAt: number;
  proposalCount: number;
  mine: (Proposal & { acceptAt: number }) | null;
}

interface DemoPlan {
  id: string;
  role: 'CLIENT' | 'PROFESSIONAL';
  sourceBookingId: string;
  pro: DemoPro | null;
  clientFirstName: string;
  slug: string;
  title: string;
  frequency: RecurringFrequency;
  anchor: Date;
  serviceCents: number;
  status: RecurringPlanStatus;
  /** start ms → who took the date out (CLIENT skip, PROFESSIONAL decline). */
  skips: Map<number, 'CLIENT' | 'PROFESSIONAL'>;
  createdAt: number;
}

export function createDemoApi() {
  const now = () => Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  let me: MeDto | null = null;
  const addresses: Array<AddressDto> = [];
  const requests: Request[] = [];
  const bookings: Booking[] = [];
  const plans: DemoPlan[] = [
    // Pro story: a fixed client who already turned a job into a weekly plan (Thursdays 14h).
    {
      id: 'plan-demo-pro',
      role: 'PROFESSIONAL',
      sourceBookingId: 'bk-demo-plan-source',
      pro: null,
      clientFirstName: 'Marina',
      slug: 'marido-de-aluguel',
      title: 'Pequenos reparos da semana',
      frequency: 'WEEKLY',
      anchor: (() => {
        let d = new Date(Date.now() - 10 * 86_400_000);
        while (new Date(d.getTime() - 3 * 3_600_000).getUTCDay() !== 4)
          d = new Date(d.getTime() + 86_400_000);
        d.setUTCHours(17, 0, 0, 0); // 14h in São Paulo
        return d;
      })(),
      serviceCents: 12000,
      status: 'ACTIVE',
      skips: new Map(),
      createdAt: Date.now() - 10 * 86_400_000,
    },
  ];
  let availability: AvailabilitySlotDto[] = DEMO_AVAILABILITY.slice();
  let packages: ServicePackageDto[] = [
    {
      id: 'my-pkg-1',
      categorySlug: 'marido-de-aluguel',
      title: 'Instalação de prateleiras e quadros (até 5)',
      description: 'Inclui buchas e parafusos.',
      priceCents: 12000,
      durationMin: 120,
      active: true,
    },
  ];
  const myPro = {
    displayName: 'Você (profissional)',
    bio: 'Perfil profissional de demonstração.',
    radiusKm: 10,
    categories: [
      { slug: 'marido-de-aluguel', yearsExperience: 8 },
      { slug: 'montagem-moveis', yearsExperience: 5 },
      { slug: 'borracheiro', yearsExperience: 6 },
    ],
  };
  const t0 = now();
  const opportunities: Opportunity[] = [
    {
      id: 'opp-1',
      categorySlug: 'marido-de-aluguel',
      title: 'Trocar chuveiro e 2 tomadas',
      description: 'Chuveiro queimou. As tomadas da cozinha estão soltas. Tenho o chuveiro novo.',
      district: 'Jardim Paulista',
      clientFirstName: 'Beatriz',
      at: { lat: DEMO_CENTER.lat - 0.012, lng: DEMO_CENTER.lng + 0.008 },
      createdAt: t0 - 25 * 60 * S,
      proposalCount: 1,
      mine: null,
    },
    {
      id: 'opp-2',
      categorySlug: 'montagem-moveis',
      title: 'Montar guarda-roupa 6 portas',
      description: 'Guarda-roupa novo, ainda na caixa. Apartamento no 4º andar com elevador.',
      district: 'Consolação',
      clientFirstName: 'Diego',
      at: { lat: DEMO_CENTER.lat + 0.01, lng: DEMO_CENTER.lng - 0.006 },
      createdAt: t0 - 70 * 60 * S,
      proposalCount: 3,
      mine: null,
    },
    {
      id: 'opp-3',
      categorySlug: 'marido-de-aluguel',
      title: 'Instalar suporte de TV 55"',
      description: 'Parede de alvenaria. Preciso esconder os fios também, se possível.',
      district: 'Bela Vista',
      clientFirstName: 'Helena',
      at: { lat: DEMO_CENTER.lat + 0.004, lng: DEMO_CENTER.lng + 0.003 },
      createdAt: t0 - 3 * 3600 * S,
      proposalCount: 0,
      mine: null,
    },
  ];
  const home = () => addresses.find((a) => a.isDefault)?.location ?? DEMO_CENTER;

  // ───── Chat & notifications ─────
  const chat = createDemoChat(now);
  const PAID: BookingStatus[] = [
    'CONFIRMED',
    'EN_ROUTE',
    'IN_PROGRESS',
    'AWAITING_CONFIRMATION',
    'COMPLETED',
  ];
  const isPaid = (bookingId: string | null) =>
    !!bookingId && PAID.includes(bookings.find((b) => b.id === bookingId)?.status ?? 'CANCELLED');
  const PAID_NOTE = 'Pagamento confirmado. A partir de agora, contatos e endereço estão liberados.';
  for (const o of opportunities.filter((x) => x.proposalCount < 2))
    chat.notify(
      {
        type: 'REQUEST_NEW_OPPORTUNITY',
        category: demoCategory(o.categorySlug).name,
        district: o.district,
      },
      { screen: 'opportunity', id: o.id },
      o.createdAt,
    );

  // ───── Time-driven simulation ─────
  function addEvent(b: Booking, to: BookingStatus, at: number) {
    b.status = to;
    b.events.push({ toStatus: to, at: iso(at) });
  }
  function tick() {
    const t = now();
    tickUrgent(t);
    for (const r of requests) {
      if (r.status !== 'OPEN') continue;
      for (const s of r.scheduled.filter(
        (x) => x.at <= t && !r.proposals.some((p) => p.proId === x.proId),
      )) {
        const prop: Proposal = {
          id: uid('prop'),
          proId: s.proId,
          priceCents: s.priceCents,
          proposedStart: iso(
            new Date(r.preferredStart).getTime() + (r.proposals.length + 1) * 3 * 3600 * S,
          ),
          message: s.message,
          createdAt: s.at,
          status: 'SENT',
        };
        r.proposals.push(prop);
        const proName = proById(s.proId)?.name ?? 'Profissional';
        const conv = chat.ensure({
          id: `conv-${prop.id}`,
          viewerRole: 'CLIENT',
          counterpart: proName,
          title: r.title,
          categoryIcon: demoCategory(r.categorySlug).icon,
          requestId: r.id,
          bookingId: null,
          unlocked: () => prop.status === 'ACCEPTED' && isPaid(r.bookingId),
          createdAt: s.at,
        });
        chat.proposalNote(conv, prop.priceCents, prop.proposedStart, s.at);
        if (s.message) chat.incoming(conv, s.message, s.at, false);
        chat.notify(
          { type: 'PROPOSAL_RECEIVED', proName, priceCents: prop.priceCents, title: r.title },
          { screen: 'request', id: r.id },
          s.at,
        );
      }
    }
    for (const b of bookings) {
      if (
        b.role === 'PROFESSIONAL' &&
        b.urgent?.priceChange &&
        t >= b.urgent.priceChange.at + 5 * S
      ) {
        // Pro story: the fictional client approves the new price after 5 s.
        const pc = b.urgent.priceChange;
        b.serviceCents = pc.proposedCents;
        b.urgent.priceChange = null;
        b.urgent.finalPriceSet = true;
        chat.notify(
          { type: 'PRICE_APPROVAL_ANSWERED', approved: true, priceCents: pc.proposedCents },
          { screen: 'booking', id: b.id },
          pc.at + 5 * S,
        );
      }
      if (b.role !== 'CLIENT' || !b.paidAt) continue;
      const u = b.urgent;
      if (u && b.status === 'IN_PROGRESS' && !u.finalPriceSet && !u.priceChange) {
        const inProgressAt = Date.parse(
          b.events.find((e) => e.toStatus === 'IN_PROGRESS')?.at ?? '',
        );
        if (t >= inProgressAt + 5 * S) {
          // Client story: the pro asks to go a little above the agreed maximum.
          const proposedCents = Math.round((u.capCents * 1.06) / 100) * 100;
          u.priceChange = {
            proposedCents,
            reason: 'A câmara de ar também precisou ser trocada.',
            at: t,
          };
          chat.notify(
            {
              type: 'PRICE_APPROVAL_REQUESTED',
              proName: b.pro?.name ?? 'Profissional',
              priceCents: proposedCents,
              capCents: u.capCents,
            },
            { screen: 'booking', id: b.id },
            t,
          );
        }
      }
      // Urgent: shorter wait to leave, ~36 s of approach, and finishing waits for the final price.
      const steps: Array<[BookingStatus, BookingStatus, number]> = u
        ? [
            ['CONFIRMED', 'EN_ROUTE', 4],
            ['EN_ROUTE', 'IN_PROGRESS', 40],
          ]
        : [
            ['CONFIRMED', 'EN_ROUTE', 8],
            ['EN_ROUTE', 'IN_PROGRESS', 16],
            ['IN_PROGRESS', 'AWAITING_CONFIRMATION', 24],
          ];
      if (u?.answeredAt && b.status === 'IN_PROGRESS' && t >= u.answeredAt + 6 * S) {
        addEvent(b, 'AWAITING_CONFIRMATION', u.answeredAt + 6 * S);
        chat.notify(
          { type: 'BOOKING_AWAITING_CONFIRMATION', proName: b.pro?.name ?? 'Profissional' },
          { screen: 'booking', id: b.id },
          u.answeredAt + 6 * S,
        );
      }
      for (const [from, to, sec] of steps)
        if (b.status === from && t >= b.paidAt + sec * S) {
          const at = b.paidAt + sec * S;
          addEvent(b, to, at);
          const proName = b.pro?.name ?? 'Profissional';
          chat.notify(
            to === 'EN_ROUTE'
              ? { type: 'BOOKING_EN_ROUTE', proName }
              : to === 'IN_PROGRESS'
                ? { type: 'BOOKING_IN_PROGRESS', proName }
                : { type: 'BOOKING_AWAITING_CONFIRMATION', proName },
            { screen: 'booking', id: b.id },
            at,
          );
        }
    }
    for (const o of opportunities) {
      const mine = o.mine;
      if (!mine || mine.status !== 'SENT' || t < mine.acceptAt) continue;
      mine.status = 'ACCEPTED';
      const b: Booking = {
        id: uid('bk'),
        role: 'PROFESSIONAL',
        pro: null,
        clientFirstName: o.clientFirstName,
        categorySlug: o.categorySlug,
        title: o.title,
        scheduledStart: mine.proposedStart,
        serviceCents: mine.priceCents,
        status: 'PENDING_PAYMENT',
        events: [],
        paidAt: mine.acceptAt + 2 * S,
        cancellationFeeCents: null,
        cancelledBy: null,
        createdAt: mine.acceptAt,
        convId: `conv-${mine.id}`,
      };
      addEvent(b, 'PENDING_PAYMENT', mine.acceptAt);
      addEvent(b, 'CONFIRMED', mine.acceptAt + 2 * S);
      bookings.push(b);
      const conv = chat.convs.get(`conv-${mine.id}`);
      if (conv) {
        conv.bookingId = b.id;
        chat.system(conv, PAID_NOTE, mine.acceptAt + 2 * S);
      }
      chat.notify(
        { type: 'PROPOSAL_ACCEPTED', clientName: o.clientFirstName, title: o.title },
        { screen: 'booking', id: b.id },
        mine.acceptAt,
      );
      chat.notify(
        {
          type: 'BOOKING_PAID',
          clientName: o.clientFirstName,
          when: formatSaoPaulo(b.scheduledStart),
        },
        { screen: 'booking', id: b.id },
        mine.acceptAt + 2 * S,
      );
    }
  }

  // ───── DTO builders ─────
  const proById = (id: string) => DEMO_PROS.find((p) => p.id === id);
  function card(p: DemoPro, slug?: string): ProfessionalCardDto {
    const craftSlug = slug ?? p.categories[0]?.slug ?? '';
    const pkg = p.packages
      .filter((k) => !slug || k.categorySlug === slug)
      .sort((a, b) => a.priceCents - b.priceCents)[0];
    return {
      id: p.id,
      displayName: p.name,
      avatarUrl: null,
      verified: true,
      craft: demoCategory(craftSlug).name,
      distanceKm: publicDistanceKm(distanceM(home(), p.at)),
      ratingSum: p.ratingSum,
      ratingCount: p.ratingCount,
      completedJobs: p.completedJobs,
      startingPriceCents: pkg?.priceCents ?? categoryOf(craftSlug)?.startingPriceCents ?? 0,
    };
  }
  function proposalDto(p: Proposal): ProposalDto {
    const pro = proById(p.proId);
    return {
      id: p.id,
      status: p.status,
      priceCents: p.priceCents,
      proposedStart: p.proposedStart,
      message: p.message,
      expiresAt: iso(p.createdAt + 24 * 3600 * S),
      createdAt: iso(p.createdAt),
      conversationId: `conv-${p.id}`,
      professional: {
        id: p.proId,
        displayName: pro?.name ?? 'Profissional',
        avatarUrl: null,
        verified: true,
        ratingSum: pro?.ratingSum ?? 0,
        ratingCount: pro?.ratingCount ?? 0,
        completedJobs: pro?.completedJobs ?? 0,
      },
    };
  }
  function requestDto(r: Request): ServiceRequestDto {
    const a = addresses.find((x) => x.isDefault);
    const visible = r.proposals.filter((p) => p.status === 'SENT' || p.status === 'ACCEPTED');
    return {
      id: r.id,
      status: r.status,
      category: demoCategory(r.categorySlug),
      title: r.title,
      description: r.description,
      preferredStart: r.preferredStart,
      preferredEnd: r.preferredEnd,
      address: a
        ? { street: a.street, number: a.number, district: a.district, city: a.city }
        : null,
      proposalCount: visible.length,
      maxProposals: 5,
      expiresAt: r.preferredEnd,
      createdAt: iso(r.createdAt),
      bookingId: r.bookingId,
      proposals: visible.map(proposalDto).sort((x, y) => x.priceCents - y.priceCents),
    };
  }
  /** Same rule as the API (BookingsService.actionsFor, DEC-035). */
  function actionsFor(b: Booking): BookingDto['allowedActions'] {
    const base = bookingActionsFor(b.status, b.role);
    const u = b.urgent;
    if (!u) return base;
    if (b.role === 'CLIENT') return u.priceChange ? [...base, 'ANSWER_PRICE'] : base;
    if (u.priceChange) return base.filter((a) => a !== 'AWAITING_CONFIRMATION');
    return b.status === 'IN_PROGRESS' && !u.finalPriceSet ? [...base, 'SET_FINAL_PRICE'] : base;
  }
  function bookingDto(b: Booking): BookingDto {
    const price = priceFor(b.categorySlug, b.serviceCents);
    const a = addresses.find((x) => x.isDefault);
    const paid = [
      'CONFIRMED',
      'EN_ROUTE',
      'IN_PROGRESS',
      'AWAITING_CONFIRMATION',
      'COMPLETED',
    ].includes(b.status);
    const address =
      b.role === 'CLIENT'
        ? a
          ? {
              street: a.street,
              number: a.number,
              complement: a.complement,
              district: a.district,
              city: a.city,
              state: a.state,
            }
          : null
        : paid
          ? {
              street: 'Rua Haddock Lobo',
              number: '595',
              complement: 'Apto 41',
              district: 'Cerqueira César',
              city: 'São Paulo',
              state: 'SP',
            }
          : null;
    return {
      id: b.id,
      status: b.status,
      mode: b.urgent ? 'URGENT' : 'SCHEDULED',
      category: demoCategory(b.categorySlug),
      title: b.title,
      scheduledStart: b.scheduledStart,
      price,
      address,
      district: b.role === 'CLIENT' ? (a?.district ?? null) : 'Cerqueira César',
      urgent: b.urgent
        ? {
            pickupLabel: b.urgent.pickupLabel,
            destinationLabel: b.urgent.destinationLabel,
            pickup: b.urgent.pickup,
            destination: null,
            capCents: b.urgent.capCents,
            finalPriceSet: b.urgent.finalPriceSet,
            priceChange: b.urgent.priceChange
              ? {
                  proposedCents: b.urgent.priceChange.proposedCents,
                  reason: b.urgent.priceChange.reason,
                }
              : null,
          }
        : null,
      client: {
        firstName: b.role === 'CLIENT' ? (me?.name?.split(' ')[0] ?? 'Você') : b.clientFirstName,
      },
      professional: {
        id: b.pro?.id ?? 'me',
        displayName: b.pro?.name ?? myPro.displayName,
        avatarUrl: null,
        verified: true,
      },
      recurring: (() => {
        const p = plans.find((x) => x.id === b.planId);
        return p
          ? { planId: p.id, label: recurrenceLabel({ frequency: p.frequency, anchor: p.anchor }) }
          : null;
      })(),
      canMakeRecurring:
        b.role === 'CLIENT' &&
        b.status === 'COMPLETED' &&
        !b.urgent &&
        !b.planId &&
        !plans.some(
          (p) =>
            p.sourceBookingId === b.id ||
            (p.status !== 'CANCELLED' && p.pro?.id === b.pro?.id && p.slug === b.categorySlug),
        ),
      viewerRole: b.role,
      allowedActions: actionsFor(b),
      cancellationFeeCents: b.cancellationFeeCents,
      cancelledBy: b.cancelledBy,
      events: b.events,
      createdAt: iso(b.createdAt),
    };
  }
  function opportunityDto(o: Opportunity): OpportunityDto {
    return {
      id: o.id,
      category: demoCategory(o.categorySlug),
      title: o.title,
      description: o.description,
      district: o.district,
      city: 'São Paulo',
      distanceKm: publicDistanceKm(distanceM(home(), o.at)),
      preferredStart: iso(o.createdAt + 20 * 3600 * S),
      preferredEnd: iso(o.createdAt + 5 * 86_400 * S),
      budgetHintCents: null,
      proposalCount: o.proposalCount + (o.mine ? 1 : 0),
      maxProposals: 5,
      clientFirstName: o.clientFirstName,
      createdAt: iso(o.createdAt),
      myProposal: o.mine
        ? {
            id: o.mine.id,
            status: o.mine.status,
            priceCents: o.mine.priceCents,
            proposedStart: o.mine.proposedStart,
            conversationId: `conv-${o.mine.id}`,
          }
        : null,
      commissionBps: categoryOf(o.categorySlug)?.commissionBps ?? 1500,
    };
  }
  function proProfileDto(): ProProfileDto {
    return {
      id: 'me',
      status: 'APPROVED',
      displayName: myPro.displayName,
      bio: myPro.bio,
      cpfLast4: '4725',
      birthDate: '1988-04-12',
      categories: myPro.categories.map((c) => ({
        ...c,
        name: demoCategory(c.slug).name,
        requiresBackgroundCheck: categoryOf(c.slug)?.requiresBackgroundCheck ?? false,
      })),
      baseLocation: home(),
      serviceRadiusKm: myPro.radiusKm,
      documents: { DOCUMENT: true, SELFIE: true, BACKGROUND_CHECK: true },
      rejectionReason: null,
      verifiedAt: iso(t0 - 30 * 86_400 * S),
      checklist: (['identity', 'services', 'area', 'documents'] as const).map((key) => ({
        key,
        done: true,
        missing: [],
      })),
    };
  }

  // ───── Router ─────
  type Body = Record<string, unknown>;
  type Handler = (m: RegExpMatchArray, body: Body, query: URLSearchParams) => Res;
  const routes: Array<[string, RegExp, Handler]> = [];
  const on = (method: string, pattern: string, h: Handler) =>
    routes.push([method, new RegExp(`^${pattern}$`), h]);
  const tokens = {
    accessToken: 'demo-access',
    refreshToken: 'demo-refresh-token-0000000000000000000000000',
    accessTokenExpiresIn: 900,
  };

  on('POST', '/auth/otp/request', (_m, b) =>
    normalizeBrMobile(str(b.phone))
      ? reply(202, { expiresInSec: 300, resendInSec: 60 })
      : fail(400, 'VALIDATION_FAILED', 'Informe um celular válido com DDD.'),
  );
  on('POST', '/auth/otp/verify', (_m, b) => {
    if (b.code !== DEMO_OTP)
      return fail(401, 'AUTH_INVALID_OTP', `Na demonstração, o código é ${DEMO_OTP}.`);
    if (!me && (!b.name || b.acceptTerms !== true))
      return fail(
        422,
        'AUTH_PROFILE_REQUIRED',
        'Informe seu nome e aceite os Termos de Uso para criar a conta.',
      );
    if (!me) {
      me = {
        id: 'demo-user',
        phone: normalizeBrMobile(str(b.phone)) ?? '+5511999999999',
        name: str(b.name),
        email: null,
        roles: ['CLIENT', 'PROFESSIONAL'],
        createdAt: iso(now()),
      };
      // Pre-filled address so the presenter lands on real nearby results.
      addresses.push({
        id: 'addr-1',
        label: 'Casa',
        zip: '01310-100',
        street: 'Av. Paulista',
        number: '1000',
        complement: 'Apto 82',
        district: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
        location: DEMO_CENTER,
        locationApproximate: false,
        isDefault: true,
      });
    }
    return reply(200, { ...tokens, isNewUser: true });
  });
  on('POST', '/auth/refresh', () => reply(200, tokens));
  on('POST', '/auth/logout', () => reply(204, null));
  on('GET', '/me', () =>
    me
      ? reply(200, me as unknown as Body)
      : fail(401, 'AUTH_REQUIRED', 'Faça login para continuar.'),
  );
  on('PATCH', '/me', (_m, b) => {
    if (!me) return fail(401, 'AUTH_REQUIRED', 'Faça login.');
    me = {
      ...me,
      ...(typeof b.name === 'string' ? { name: b.name } : {}),
      ...(b.email !== undefined ? { email: (b.email as string | null) ?? null } : {}),
    };
    return reply(200, me as unknown as Body);
  });
  on('GET', '/catalog/categories', () => reply(200, DEMO_CATEGORIES));

  on('GET', '/me/addresses', () => reply(200, addresses));
  on('POST', '/me/addresses', (_m, b) => {
    const loc = (b.location as AddressDto['location']) ?? DEMO_CENTER;
    const a: AddressDto = {
      id: uid('addr'),
      label: (b.label as string) ?? null,
      zip: str(b.zip),
      street: str(b.street),
      number: str(b.number),
      complement: (b.complement as string) ?? null,
      district: str(b.district),
      city: str(b.city),
      state: str(b.state).toUpperCase(),
      location: loc,
      locationApproximate: !b.location,
      isDefault: addresses.length === 0 || b.isDefault === true,
    };
    if (a.isDefault) addresses.forEach((x) => (x.isDefault = false));
    addresses.push(a);
    return reply(201, a as unknown as Body);
  });
  on('PATCH', '/me/addresses/([^/]+)', (m, b) => {
    const a = addresses.find((x) => x.id === m[1]);
    if (!a) return fail(404, 'ADDRESS_NOT_FOUND', 'Endereço não encontrado.');
    if (b.isDefault === true) addresses.forEach((x) => (x.isDefault = x.id === a.id));
    return reply(200, a as unknown as Body);
  });
  on('DELETE', '/me/addresses/([^/]+)', (m) => {
    const i = addresses.findIndex((x) => x.id === m[1]);
    if (i >= 0) {
      const [removed] = addresses.splice(i, 1);
      if (removed?.isDefault && addresses[0]) addresses[0].isDefault = true;
    }
    return reply(204, null);
  });

  on('GET', '/search/professionals', (_m, _b, q) => {
    const origin = { lat: Number(q.get('lat')), lng: Number(q.get('lng')) };
    const slug = q.get('category') ?? undefined;
    const sort = q.get('sort') ?? 'relevance';
    const limit = Number(q.get('limit') ?? 20);
    const offset = Number(q.get('cursor') ?? 0) || 0;
    const ranked = DEMO_PROS.filter((p) => !slug || p.categories.some((c) => c.slug === slug))
      .map((p) => ({ p, d: distanceM(origin, p.at) }))
      .filter(({ p, d }) => d <= p.radiusM)
      .map(({ p, d }) => ({
        p,
        d,
        score: relevanceScore({
          ratingSum: p.ratingSum,
          ratingCount: p.ratingCount,
          distanceM: d,
          serviceRadiusM: p.radiusM,
          acceptanceRateBps: p.acceptanceRateBps,
          avgResponseSec: p.avgResponseSec,
          completedJobs: p.completedJobs,
          daysSinceActive: 1,
        }),
        rating: bayesianRating(p.ratingSum, p.ratingCount),
        price: card(p, slug).startingPriceCents,
      }));
    const sorters: Record<
      string,
      (a: (typeof ranked)[number], b: (typeof ranked)[number]) => number
    > = {
      relevance: (a, b) => b.score - a.score,
      distance: (a, b) => a.d - b.d,
      rating: (a, b) => b.rating - a.rating,
      price: (a, b) => a.price - b.price,
    };
    ranked.sort(sorters[sort] ?? sorters.relevance);
    const page = ranked.slice(offset, offset + limit);
    return reply(200, {
      items: page.map(({ p }) => card(p, slug)),
      nextCursor: offset + limit < ranked.length ? String(offset + limit) : null,
      total: ranked.length,
    });
  });
  on('GET', '/professionals/([^/]+)', (m) => {
    const p = proById(m[1] ?? '');
    if (!p) return fail(404, 'PROFESSIONAL_NOT_FOUND', 'Profissional não encontrado.');
    const reviews =
      p.ratingCount === 0
        ? []
        : REVIEW_SNIPPETS.map((r, i) => ({
            id: `${p.id}-r${i}`,
            rating: r.rating,
            comment: r.comment,
            tags: r.tags,
            authorFirstName: r.author,
            publishedAt: iso(t0 - (i + 1) * 4 * 86_400 * S),
            reply: null,
          }));
    const dto: PublicProfessionalDto = {
      id: p.id,
      displayName: p.name,
      avatarUrl: null,
      bio: p.bio,
      verified: true,
      memberSince: p.memberSince,
      categories: p.categories.map((c) => ({
        slug: c.slug,
        name: demoCategory(c.slug).name,
        yearsExperience: c.years,
      })),
      ratingSum: p.ratingSum,
      ratingCount: p.ratingCount,
      completedJobs: p.completedJobs,
      avgResponseMin: Math.max(1, Math.round(p.avgResponseSec / 60)),
      serviceRadiusKm: Math.round(p.radiusM / 1000),
      distanceKm: publicDistanceKm(distanceM(home(), p.at)),
      packages: p.packages,
      availability: DEMO_AVAILABILITY,
      reviews,
    };
    return reply(200, dto as unknown as Body);
  });

  // Client: requests & proposals
  on('POST', '/requests', (_m, b) => {
    const slug = str(b.categorySlug);
    const near = DEMO_PROS.filter((p) => p.categories.some((c) => c.slug === slug))
      .sort((x, y) => distanceM(home(), x.at) - distanceM(home(), y.at))
      .slice(0, 3);
    const ref = categoryOf(slug)?.startingPriceCents ?? 15000;
    const created = now();
    const messages = [
      'Posso ir no horário que preferir. Levo todo o material.',
      'Faço com garantia de 30 dias. Valor fechado, sem surpresa.',
      'Tenho experiência com esse tipo de serviço. Deixo tudo limpo no final.',
    ];
    const r: Request = {
      id: uid('req'),
      categorySlug: slug,
      title: str(b.title),
      description: str(b.description),
      preferredStart: str(b.preferredStart),
      preferredEnd: str(b.preferredEnd),
      createdAt: created,
      status: 'OPEN',
      scheduled: near.map((p, i) => ({
        proId: p.id,
        at: created + [4, 9, 15][i]! * S,
        priceCents: Math.round((ref * (1 + i * 0.12 + 0.05)) / 500) * 500,
        message: messages[i] ?? '',
      })),
      proposals: [],
      bookingId: null,
    };
    requests.unshift(r);
    return reply(201, requestDto(r) as unknown as Body);
  });
  on('GET', '/requests', () => reply(200, requests.map(requestDto)));
  on('GET', '/requests/([^/]+)', (m) => {
    const r = requests.find((x) => x.id === m[1]);
    return r
      ? reply(200, requestDto(r) as unknown as Body)
      : fail(404, 'REQUEST_NOT_FOUND', 'Pedido não encontrado.');
  });
  on('POST', '/requests/([^/]+)/cancel', (m) => {
    const r = requests.find((x) => x.id === m[1]);
    if (!r) return fail(404, 'REQUEST_NOT_FOUND', 'Pedido não encontrado.');
    r.status = 'CANCELLED';
    r.scheduled = [];
    return reply(200, requestDto(r) as unknown as Body);
  });
  on('POST', '/proposals/([^/]+)/accept', (m) => {
    const r = requests.find((x) => x.proposals.some((p) => p.id === m[1]));
    const p = r?.proposals.find((x) => x.id === m[1]);
    if (!r || !p) return fail(404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    if (r.status !== 'OPEN' || p.status !== 'SENT')
      return fail(409, 'PROPOSAL_UNAVAILABLE', 'Esta proposta não está mais disponível.');
    r.status = 'BOOKED';
    r.scheduled = [];
    r.proposals.forEach((x) => (x.status = x.id === p.id ? 'ACCEPTED' : 'DECLINED'));
    const b: Booking = {
      id: uid('bk'),
      role: 'CLIENT',
      pro: proById(p.proId) ?? null,
      clientFirstName: '',
      categorySlug: r.categorySlug,
      title: r.title,
      scheduledStart: p.proposedStart,
      serviceCents: p.priceCents,
      status: 'PENDING_PAYMENT',
      events: [],
      paidAt: null,
      cancellationFeeCents: null,
      cancelledBy: null,
      createdAt: now(),
      convId: `conv-${p.id}`,
    };
    addEvent(b, 'PENDING_PAYMENT', now());
    bookings.unshift(b);
    r.bookingId = b.id;
    const conv = chat.convs.get(`conv-${p.id}`);
    if (conv) conv.bookingId = b.id;
    return reply(200, { bookingId: b.id });
  });

  // Bookings (both roles)
  on('POST', '/bookings', (_m, b) => {
    const pro = DEMO_PROS.find((p) => p.packages.some((k) => k.id === b.packageId));
    const pkg = pro?.packages.find((k) => k.id === b.packageId);
    if (!pro || !pkg) return fail(404, 'PACKAGE_NOT_FOUND', 'Pacote indisponível.');
    const bk: Booking = {
      id: uid('bk'),
      role: 'CLIENT',
      pro,
      clientFirstName: '',
      categorySlug: pkg.categorySlug,
      title: pkg.title,
      scheduledStart: str(b.scheduledStart),
      serviceCents: pkg.priceCents,
      status: 'PENDING_PAYMENT',
      events: [],
      paidAt: null,
      cancellationFeeCents: null,
      cancelledBy: null,
      createdAt: now(),
      convId: null,
    };
    addEvent(bk, 'PENDING_PAYMENT', now());
    bookings.unshift(bk);
    return reply(201, bookingDto(bk) as unknown as Body);
  });
  on('GET', '/bookings', (_m, _b, q) => {
    const role = q.get('as') === 'pro' ? 'PROFESSIONAL' : 'CLIENT';
    return reply(
      200,
      bookings
        .filter((b) => b.role === role)
        .sort((x, y) => x.scheduledStart.localeCompare(y.scheduledStart))
        .map(bookingDto),
    );
  });
  const withBooking = (id: string | undefined, fn: (b: Booking) => Res) => {
    const b = bookings.find((x) => x.id === id);
    return b ? fn(b) : fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
  };
  const move = (b: Booking, to: BookingStatus, actor: 'CLIENT' | 'PROFESSIONAL' | 'SYSTEM') => {
    if (to === 'AWAITING_CONFIRMATION' && b.urgent?.priceChange)
      return fail(409, 'PRICE_APPROVAL_PENDING', 'Aguarde o cliente responder sobre o novo valor.');
    if (!canTransition(b.status, to, actor))
      return fail(409, 'BOOKING_INVALID_TRANSITION', 'Esta ação não é possível no status atual.');
    addEvent(b, to, now());
    return reply(200, bookingDto(b) as unknown as Body);
  };
  on('GET', '/bookings/([^/]+)', (m) =>
    withBooking(m[1], (b) => reply(200, bookingDto(b) as unknown as Body)),
  );
  on('GET', '/bookings/([^/]+)/tracking', (m) =>
    withBooking(m[1], (b) => {
      const u = b.urgent;
      const off = {
        sharing: false,
        position: null,
        updatedAt: null,
        distanceM: null,
        etaMin: null,
        progress: null,
        target: u?.pickup ?? null,
      };
      if (!u || !TRACKING_STATUSES.some((s) => s === b.status)) return reply(200, off);
      const t = now();
      if (b.role === 'PROFESSIONAL') return reply(200, off); // the demo user is the one sharing
      const enRouteAt = Date.parse(b.events.find((e) => e.toStatus === 'EN_ROUTE')?.at ?? '');
      const frac = b.status === 'EN_ROUTE' ? Math.min(1, (t - enRouteAt) / (36 * S)) : 0;
      const position = {
        lat: u.start.lat + (u.pickup.lat - u.start.lat) * frac,
        lng: u.start.lng + (u.pickup.lng - u.start.lng) * frac,
      };
      const distanceM = Math.round(haversineM(position, u.pickup));
      return reply(200, {
        sharing: true,
        position,
        updatedAt: iso(t - 2 * S),
        distanceM,
        etaMin: distanceM < 100 ? 0 : etaMinutes(distanceM),
        progress: frac,
        target: u.pickup,
      });
    }),
  );
  on('PUT', '/bookings/([^/]+)/location', (m, body) =>
    withBooking(m[1], (b) => {
      if (!b.urgent || b.role !== 'PROFESSIONAL')
        return fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
      if (!TRACKING_STATUSES.some((s) => s === b.status))
        return fail(409, 'TRACKING_OFF', 'A localização só é compartilhada a caminho do cliente.');
      if (!point(body)) return fail(400, 'VALIDATION_FAILED', 'Posição inválida.');
      b.urgent.lastSentAt = now();
      return reply(204, null);
    }),
  );
  on('POST', '/bookings/([^/]+)/final-price', (m, body) =>
    withBooking(m[1], (b) => {
      const u = b.urgent;
      if (!u || b.role !== 'PROFESSIONAL')
        return fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
      if (b.status !== 'IN_PROGRESS')
        return fail(409, 'FINAL_PRICE_NOT_NOW', 'Defina o valor final durante o serviço.');
      if (u.finalPriceSet || u.priceChange)
        return fail(409, 'FINAL_PRICE_ALREADY_SET', 'O valor final já foi definido.');
      const cents = Number(body.priceCents);
      const kind = classifyFinalPrice(u.capCents, cents);
      if (kind === 'TOO_HIGH')
        return fail(
          400,
          'FINAL_PRICE_TOO_HIGH',
          'O valor passa do máximo permitido para este chamado.',
        );
      if (kind === 'OK') {
        b.serviceCents = cents;
        u.finalPriceSet = true;
      } else {
        const reason = str(body.reason).trim();
        if (reason.length < 3)
          return fail(
            400,
            'FINAL_PRICE_REASON_REQUIRED',
            'Explique ao cliente por que o valor passou do máximo.',
          );
        u.priceChange = { proposedCents: cents, reason, at: now() };
      }
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/final-price/answer', (m, body) =>
    withBooking(m[1], (b) => {
      const u = b.urgent;
      if (!u || b.role !== 'CLIENT')
        return fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
      if (!u.priceChange)
        return fail(409, 'NO_PRICE_CHANGE', 'Não há novo valor aguardando sua resposta.');
      b.serviceCents = body.approve === true ? u.priceChange.proposedCents : u.capCents;
      u.priceChange = null;
      u.finalPriceSet = true;
      u.answeredAt = now();
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/pay', (m) =>
    withBooking(m[1], (b) => {
      if (b.status !== 'PENDING_PAYMENT') return reply(200, bookingDto(b) as unknown as Body);
      b.paidAt = now();
      const res = move(b, 'CONFIRMED', 'SYSTEM');
      const conv = b.convId ? chat.convs.get(b.convId) : undefined;
      if (conv) chat.system(conv, PAID_NOTE);
      return res;
    }),
  );
  on('POST', '/bookings/([^/]+)/status', (m, body) =>
    withBooking(m[1], (b) => move(b, body.to as BookingStatus, 'PROFESSIONAL')),
  );
  on('POST', '/bookings/([^/]+)/confirm', (m) =>
    withBooking(m[1], (b) => move(b, 'COMPLETED', 'CLIENT')),
  );
  on('POST', '/bookings/([^/]+)/cancel', (m) =>
    withBooking(m[1], (b) => {
      b.cancellationFeeCents =
        b.status === 'PENDING_PAYMENT'
          ? 0
          : calculateCancellationFee({
              actor: b.role,
              mode: b.urgent ? 'URGENT' : 'SCHEDULED',
              priceCents: b.serviceCents,
              now: new Date(),
              scheduledStart: new Date(b.scheduledStart),
              acceptedAt: b.urgent ? new Date(b.urgent.acceptedAt) : undefined,
              enRoute: b.status === 'EN_ROUTE',
              urgentLateFeeCents: categoryOf(b.categorySlug)?.urgent?.lateCancelFeeCents,
            }).feeCents;
      b.cancelledBy = b.role;
      return move(b, 'CANCELLED', b.role);
    }),
  );

  // ───── Recurring plans (DEC-036): same rules as the API, dates generated on read ─────

  const planBooking = (p: DemoPlan, start: Date): Booking => {
    const b: Booking = {
      id: uid('bk'),
      role: p.role,
      pro: p.pro,
      clientFirstName: p.clientFirstName,
      categorySlug: p.slug,
      title: p.title,
      scheduledStart: start.toISOString(),
      serviceCents: p.serviceCents,
      status: 'PENDING_PAYMENT',
      events: [],
      paidAt: null,
      cancellationFeeCents: null,
      cancelledBy: null,
      createdAt: now(),
      convId: null,
      planId: p.id,
    };
    addEvent(b, 'PENDING_PAYMENT', now());
    bookings.push(b);
    return b;
  };
  const generatePlan = (p: DemoPlan) => {
    if (p.status !== 'ACTIVE') return;
    const t = now();
    const dates = occurrencesBetween(
      { frequency: p.frequency, anchor: p.anchor },
      new Date(t + MIN_LEAD_TIME_MS),
      new Date(t + RECURRING_HORIZON_DAYS * 86_400_000),
    );
    for (const d of dates) {
      if (p.skips.has(d.getTime())) continue;
      if (bookings.some((b) => b.planId === p.id && b.scheduledStart === d.toISOString())) continue;
      const b = planBooking(p, d);
      if (p.role === 'CLIENT')
        chat.notify(
          {
            type: 'RECURRING_OCCURRENCE_CREATED',
            title: p.title,
            when: formatSaoPaulo(b.scheduledStart),
          },
          { screen: 'booking', id: b.id },
          t,
        );
    }
  };
  const planDto = (p: DemoPlan): RecurringPlanDto => {
    generatePlan(p);
    const t = new Date(now());
    const rule = { frequency: p.frequency, anchor: p.anchor };
    const mine = bookings.filter((b) => b.planId === p.id);
    const active = p.status === 'ACTIVE';
    const open: BookingStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS'];
    const starts = active
      ? occurrencesBetween(
          rule,
          t,
          new Date(t.getTime() + (p.frequency === 'MONTHLY' ? 200 : 90) * 86_400_000),
          RECURRING_PREVIEW_COUNT,
        )
      : mine
          .filter((b) => open.includes(b.status) && Date.parse(b.scheduledStart) > t.getTime())
          .map((b) => new Date(b.scheduledStart));
    const price = priceFor(p.slug, p.serviceCents);
    return {
      id: p.id,
      status: p.status,
      frequency: p.frequency,
      label: recurrenceLabel(rule),
      title: p.title,
      category: demoCategory(p.slug),
      price: { serviceCents: price.serviceCents, totalCents: price.totalCents },
      addressLabel:
        p.role === 'CLIENT'
          ? (() => {
              const a = addresses.find((x) => x.isDefault);
              return a ? `${a.street}, ${a.number}` : null;
            })()
          : null,
      district:
        p.role === 'CLIENT' ? (addresses.find((x) => x.isDefault)?.district ?? null) : 'Pinheiros',
      professional: {
        id: p.pro?.id ?? 'me',
        displayName: p.pro?.name ?? myPro.displayName,
        avatarUrl: null,
      },
      client: {
        firstName: p.role === 'CLIENT' ? (me?.name?.split(' ')[0] ?? 'Você') : p.clientFirstName,
      },
      viewerRole: p.role,
      sourceBookingId: p.sourceBookingId,
      createdAt: iso(p.createdAt),
      upcoming: starts.map((start) => {
        const skip = p.skips.get(start.getTime());
        const b = mine.find((x) => x.scheduledStart === start.toISOString()) ?? null;
        const state = skip
          ? skip === 'CLIENT'
            ? 'SKIPPED'
            : 'DECLINED'
          : b
            ? 'BOOKED'
            : 'PLANNED';
        const isOpen =
          state === 'PLANNED' || (state === 'BOOKED' && b !== null && open.includes(b.status));
        return {
          start: start.toISOString(),
          state,
          bookingId: b?.id ?? null,
          bookingStatus: b?.status ?? null,
          canSkip:
            p.role === 'CLIENT' && active && isOpen && canClientSkip(start, b?.status ?? null, t),
          canDecline:
            p.role === 'PROFESSIONAL' &&
            p.status !== 'CANCELLED' &&
            isOpen &&
            canProDecline(start, b?.status ?? null, t),
        };
      }),
      allowedActions: recurringActionsFor(p.status, p.role),
    };
  };
  const withPlan = (id: string | undefined, fn: (p: DemoPlan) => Res) => {
    const p = plans.find((x) => x.id === id);
    return p ? fn(p) : fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
  };
  const dropUnpaid = (p: DemoPlan) => {
    for (const b of bookings)
      if (
        b.planId === p.id &&
        b.status === 'PENDING_PAYMENT' &&
        Date.parse(b.scheduledStart) > now()
      ) {
        b.cancellationFeeCents = 0;
        b.cancelledBy = 'CLIENT';
        addEvent(b, 'CANCELLED', now());
        b.planId = undefined;
      }
  };
  const planReply = (p: DemoPlan) => reply(200, planDto(p) as unknown as Body);

  on('POST', '/recurring-plans', (_m, body) => {
    const b = bookings.find((x) => x.id === body.bookingId);
    if (!b || b.role !== 'CLIENT')
      return fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
    if (!bookingDto(b).canMakeRecurring)
      return fail(
        409,
        'PLAN_ALREADY_EXISTS',
        'Você já tem um plano com este profissional para este serviço.',
      );
    const frequency = RECURRING_FREQUENCIES.find((f) => f === body.frequency);
    if (!frequency) return fail(400, 'VALIDATION_FAILED', 'Escolha a frequência.');
    const p: DemoPlan = {
      id: uid('plan'),
      role: 'CLIENT',
      sourceBookingId: b.id,
      pro: b.pro,
      clientFirstName: '',
      slug: b.categorySlug,
      title: b.title,
      frequency,
      anchor: new Date(b.scheduledStart),
      serviceCents: b.serviceCents,
      status: 'ACTIVE',
      skips: new Map(),
      createdAt: now(),
    };
    plans.unshift(p);
    return reply(201, planDto(p) as unknown as Body);
  });
  on('GET', '/recurring-plans', (_m, _b, q) => {
    const role = q.get('as') === 'pro' ? 'PROFESSIONAL' : 'CLIENT';
    return reply(200, plans.filter((p) => p.role === role).map(planDto));
  });
  on('GET', '/recurring-plans/([^/]+)', (m) => withPlan(m[1], planReply));
  on('POST', '/recurring-plans/([^/]+)/pause', (m) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'CLIENT') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      if (p.status !== 'ACTIVE') return fail(409, 'PLAN_NOT_ACTIVE', 'Este plano não está ativo.');
      p.status = 'PAUSED';
      dropUnpaid(p);
      return planReply(p);
    }),
  );
  on('POST', '/recurring-plans/([^/]+)/resume', (m) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'CLIENT') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      if (p.status !== 'PAUSED')
        return fail(409, 'PLAN_NOT_PAUSED', 'Este plano não está pausado.');
      p.status = 'ACTIVE';
      return planReply(p);
    }),
  );
  on('POST', '/recurring-plans/([^/]+)/cancel', (m) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'CLIENT') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      if (p.status === 'CANCELLED')
        return fail(409, 'PLAN_NOT_ACTIVE', 'Este plano não está ativo.');
      p.status = 'CANCELLED';
      dropUnpaid(p);
      return planReply(p);
    }),
  );
  const occurrenceOf = (p: DemoPlan, body: Body) => {
    const start = new Date(str(body.start));
    return start.getTime() > now() &&
      isOccurrence({ frequency: p.frequency, anchor: p.anchor }, start)
      ? start
      : null;
  };
  on('POST', '/recurring-plans/([^/]+)/skip', (m, body) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'CLIENT') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      const start = occurrenceOf(p, body);
      if (!start) return fail(400, 'NOT_AN_OCCURRENCE', 'Esta data não faz parte do plano.');
      const b = bookings.find((x) => x.planId === p.id && x.scheduledStart === start.toISOString());
      if (b && b.status !== 'PENDING_PAYMENT' && b.status !== 'CANCELLED')
        return fail(
          409,
          'OCCURRENCE_ALREADY_PAID',
          'Esta data já foi paga. Para desistir, cancele pelo agendamento.',
        );
      if (b?.status === 'PENDING_PAYMENT') {
        b.cancellationFeeCents = 0;
        b.cancelledBy = 'CLIENT';
        addEvent(b, 'CANCELLED', now());
      }
      p.skips.set(start.getTime(), 'CLIENT');
      return planReply(p);
    }),
  );
  on('POST', '/recurring-plans/([^/]+)/decline', (m, body) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'PROFESSIONAL') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      const start = occurrenceOf(p, body);
      if (!start) return fail(400, 'NOT_AN_OCCURRENCE', 'Esta data não faz parte do plano.');
      const b = bookings.find((x) => x.planId === p.id && x.scheduledStart === start.toISOString());
      const status = b && b.status !== 'CANCELLED' ? b.status : null;
      if (!canProDecline(start, status, new Date(now())))
        return fail(
          409,
          'DECLINE_TOO_LATE',
          'Recuse com pelo menos 7 dias de antecedência. Para depois disso, fale com o cliente pelo chat.',
        );
      if (b && status) {
        b.cancellationFeeCents = 0;
        b.cancelledBy = 'PROFESSIONAL';
        addEvent(b, 'CANCELLED', now());
      }
      p.skips.set(start.getTime(), 'PROFESSIONAL');
      return planReply(p);
    }),
  );
  on('POST', '/recurring-plans/([^/]+)/end', (m) =>
    withPlan(m[1], (p) => {
      if (p.role !== 'PROFESSIONAL') return fail(404, 'PLAN_NOT_FOUND', 'Plano não encontrado.');
      if (p.status === 'CANCELLED')
        return fail(409, 'PLAN_NOT_ACTIVE', 'Este plano não está ativo.');
      p.status = 'CANCELLED';
      for (const b of bookings)
        if (
          b.planId === p.id &&
          (b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') &&
          canProDecline(new Date(b.scheduledStart), b.status, new Date(now()))
        ) {
          b.cancellationFeeCents = 0;
          b.cancelledBy = 'PROFESSIONAL';
          addEvent(b, 'CANCELLED', now());
        }
      return planReply(p);
    }),
  );

  on('GET', '/bookings/([^/]+)/conversation', (m) =>
    withBooking(m[1], (b) => {
      if (!b.convId) {
        // Package bookings have no proposal: the conversation is created on demand, like the API.
        const conv = chat.ensure({
          id: `conv-${b.id}`,
          viewerRole: b.role,
          counterpart: b.role === 'CLIENT' ? (b.pro?.name ?? 'Profissional') : b.clientFirstName,
          title: b.title,
          categoryIcon: demoCategory(b.categorySlug).icon,
          requestId: null,
          bookingId: b.id,
          unlocked: () => isPaid(b.id),
        });
        b.convId = conv.id;
      }
      return reply(200, { id: b.convId });
    }),
  );

  // Chat & notifications
  const noConv = () => fail(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
  on('GET', '/conversations', () => reply(200, chat.list()));
  on('GET', '/conversations/([^/]+)', (m) => {
    const c = chat.get(m[1] ?? '');
    return c ? reply(200, c as unknown as Body) : noConv();
  });
  on('GET', '/conversations/([^/]+)/messages', (m) => {
    const page = chat.messages(m[1] ?? '');
    return page ? reply(200, page) : noConv();
  });
  on('POST', '/conversations/([^/]+)/messages', (m, b) => {
    const body = str(b.body).trim();
    if (!body) return fail(400, 'VALIDATION_FAILED', 'Escreva uma mensagem.');
    const msg = chat.send(m[1] ?? '', body.slice(0, 1000));
    return msg ? reply(201, msg as unknown as Body) : noConv();
  });
  on('POST', '/conversations/([^/]+)/read', (m) =>
    chat.markRead(m[1] ?? '') ? reply(204, null) : noConv(),
  );
  on('GET', '/notifications', () => reply(200, chat.notifications()));
  on('POST', '/notifications/read', (_m, b) => {
    chat.markNotificationsRead(Array.isArray(b.ids) ? b.ids.map(str) : undefined);
    return reply(204, null);
  });
  on('POST', '/me/devices', () => reply(204, null));
  on('DELETE', '/me/devices', () => reply(204, null));

  // Professional mode
  on('GET', '/pro/profile', () => reply(200, proProfileDto() as unknown as Body));
  on('POST', '/pro/profile', () => reply(200, proProfileDto() as unknown as Body));
  on('PATCH', '/pro/profile', (_m, b) => {
    if (typeof b.displayName === 'string') myPro.displayName = b.displayName;
    if (typeof b.bio === 'string') myPro.bio = b.bio;
    if (typeof b.serviceRadiusKm === 'number') myPro.radiusKm = b.serviceRadiusKm;
    return reply(200, proProfileDto() as unknown as Body);
  });
  on('POST', '/pro/profile/submit', () => reply(200, proProfileDto() as unknown as Body));
  on('GET', '/pro/availability', () => reply(200, availability));
  on('PUT', '/pro/availability', (_m, b) => {
    availability = (b.slots as AvailabilitySlotDto[]) ?? [];
    return reply(200, availability);
  });
  on('GET', '/pro/packages', () => reply(200, packages));
  on('POST', '/pro/packages', (_m, b) => {
    const p: ServicePackageDto = {
      id: uid('pkg'),
      categorySlug: str(b.categorySlug),
      title: str(b.title),
      description: (b.description as string) ?? null,
      priceCents: Number(b.priceCents),
      durationMin: Number(b.durationMin),
      active: true,
    };
    packages = [...packages, p];
    return reply(201, p as unknown as Body);
  });
  on('DELETE', '/pro/packages/([^/]+)', (m) => {
    packages = packages.filter((p) => p.id !== m[1]);
    return reply(204, null);
  });
  on('GET', '/pro/opportunities', () => reply(200, opportunities.map(opportunityDto)));
  on('GET', '/pro/opportunities/([^/]+)', (m) => {
    const o = opportunities.find((x) => x.id === m[1]);
    return o
      ? reply(200, opportunityDto(o) as unknown as Body)
      : fail(404, 'REQUEST_NOT_FOUND', 'Pedido não encontrado.');
  });
  on('POST', '/pro/opportunities/([^/]+)/proposals', (m, b) => {
    const o = opportunities.find((x) => x.id === m[1]);
    if (!o) return fail(404, 'REQUEST_NOT_FOUND', 'Pedido não encontrado.');
    if (o.mine)
      return fail(409, 'PROPOSAL_EXISTS', 'Você já enviou uma proposta para este pedido.');
    const t = now();
    // The fictional client accepts and pays a few seconds later.
    o.mine = {
      id: uid('myprop'),
      proId: 'me',
      priceCents: Number(b.priceCents),
      proposedStart: str(b.proposedStart),
      message: str(b.message),
      createdAt: t,
      status: 'SENT',
      acceptAt: t + 8 * S,
    };
    const conv = chat.ensure({
      id: `conv-${o.mine.id}`,
      viewerRole: 'PROFESSIONAL',
      counterpart: o.clientFirstName,
      title: o.title,
      categoryIcon: demoCategory(o.categorySlug).icon,
      requestId: o.id,
      bookingId: null,
      unlocked: () => isPaid(conv.bookingId),
    });
    chat.proposalNote(conv, o.mine.priceCents, o.mine.proposedStart);
    if (o.mine.message) chat.send(conv.id, o.mine.message);
    return reply(201, opportunityDto(o) as unknown as Body);
  });
  on('POST', '/pro/proposals/([^/]+)/withdraw', (m) => {
    const o = opportunities.find((x) => x.mine?.id === m[1]);
    if (o) o.mine = null;
    return reply(204, null);
  });

  // ───── Urgent dispatch (PRODUCT §4.4) ─────
  // Client: the nearest demo pro of the category accepts ~9 s after the call.
  // Pro: going online brings a nearby call ~6 s later; unanswered calls expire after 30 s.
  const calls: UrgentCall[] = [];
  let presence = { online: false, since: 0 };
  let offer: (DispatchOfferDto & { at: number }) | null = null;
  let nextOfferAt = 0;
  const urgentPricing = (slug: string) => {
    const u = categoryOf(slug)?.urgent;
    return u ? { baseCents: u.baseCents, perKmCents: u.perKmCents } : null;
  };
  const nearestPro = (slug: string, at: { lat: number; lng: number }) =>
    DEMO_PROS.filter((p) => p.categories.some((c) => c.slug === slug)).sort(
      (x, y) => distanceM(at, x.at) - distanceM(at, y.at),
    )[0] ?? null;
  const point = (v: unknown) => {
    const o = (v ?? {}) as { lat?: unknown; lng?: unknown };
    return typeof o.lat === 'number' && typeof o.lng === 'number'
      ? { lat: o.lat, lng: o.lng }
      : null;
  };
  function quoteFor(
    slug: string,
    pickup: { lat: number; lng: number },
    dest: { lat: number; lng: number } | null,
  ) {
    const pricing = urgentPricing(slug);
    if (!pricing) return null;
    const pro = nearestPro(slug, pickup);
    const approachM = pro ? distanceM(pickup, pro.at) : null;
    const q = quoteUrgent(
      pricing,
      { tripM: dest ? haversineM(pickup, dest) : null, approachM },
      new Date(),
    );
    const online = DEMO_PROS.filter(
      (p) => p.categories.some((c) => c.slug === slug) && distanceM(pickup, p.at) <= 20_000,
    ).length;
    return {
      ...q,
      onlineNearby: online,
      etaMin: approachM === null ? null : etaMinutes(approachM),
    };
  }
  function callDto(c: UrgentCall): UrgentCallDto {
    const wave = dispatchWave(now() - c.createdAt) ?? DISPATCH_WAVES_KM.length - 1;
    return {
      id: c.id,
      status: c.status,
      category: demoCategory(c.slug),
      pickupLabel: c.pickupLabel,
      destinationLabel: c.destinationLabel,
      quote: c.quote,
      wave,
      radiusKm: DISPATCH_WAVES_KM[wave] ?? 20,
      notifiedCount: 2 + wave * 3,
      bookingId: c.bookingId,
      searchEndsAt: iso(c.createdAt + DISPATCH_WAVES_KM.length * 30 * S),
      createdAt: iso(c.createdAt),
    };
  }
  function urgentBooking(
    role: Booking['role'],
    pro: DemoPro | null,
    slug: string,
    serviceCents: number,
    at: number,
    labels: { pickupLabel: string; destinationLabel: string | null },
    place: {
      pickup: { lat: number; lng: number };
      start: { lat: number; lng: number };
      capCents: number;
    },
    clientFirstName = 'Rafael',
  ): Booking {
    const b: Booking = {
      id: uid('bk'),
      role,
      pro,
      clientFirstName,
      categorySlug: slug,
      title: 'Chamado urgente',
      scheduledStart: iso(at),
      serviceCents,
      status: 'PENDING_PAYMENT',
      events: [],
      paidAt: role === 'CLIENT' ? at : null,
      cancellationFeeCents: null,
      cancelledBy: null,
      createdAt: at,
      convId: null,
      urgent: {
        ...labels,
        ...place,
        acceptedAt: at,
        finalPriceSet: false,
        priceChange: null,
        answeredAt: null,
        lastSentAt: null,
      },
    };
    addEvent(b, 'PENDING_PAYMENT', at);
    addEvent(b, 'CONFIRMED', at);
    bookings.push(b);
    const conv = chat.ensure({
      id: `conv-${b.id}`,
      viewerRole: role,
      counterpart: role === 'CLIENT' ? (pro?.name ?? 'Profissional') : clientFirstName,
      title: b.title,
      categoryIcon: demoCategory(slug).icon,
      requestId: null,
      bookingId: b.id,
      unlocked: () => isPaid(b.id),
      createdAt: at,
    });
    b.convId = conv.id;
    chat.system(
      conv,
      'Chamado aceito. O pagamento já estava autorizado: contatos e local liberados.',
      at,
    );
    return b;
  }
  function tickUrgent(t: number) {
    for (const c of calls) {
      if (c.status !== 'SEARCHING') continue;
      if (c.pro && t >= c.acceptAt) {
        c.status = 'ASSIGNED';
        // The demo pro starts ~3,5 km away so the approach is visible for ~36 s.
        const start = { lat: c.pickup.lat + 3.5 / 111.32, lng: c.pickup.lng };
        const b = urgentBooking(
          'CLIENT',
          c.pro,
          c.slug,
          c.quote.estimateCents,
          c.acceptAt,
          { pickupLabel: c.pickupLabel, destinationLabel: c.destinationLabel },
          { pickup: c.pickup, start, capCents: c.quote.maxCents },
        );
        c.bookingId = b.id;
        chat.notify(
          { type: 'URGENT_ASSIGNED', proName: c.pro.name, etaMin: 12 },
          { screen: 'booking', id: b.id },
          c.acceptAt,
        );
      } else if (dispatchWave(t - c.createdAt) === null) {
        c.status = 'NO_PROFESSIONAL';
        chat.notify(
          { type: 'URGENT_NO_PROFESSIONAL', category: demoCategory(c.slug).name },
          { screen: 'urgent', id: c.id },
          t,
        );
      }
    }
    if (offer && t > Date.parse(offer.expiresAt)) {
      offer = null;
      nextOfferAt = t + 20 * S;
    }
    if (presence.online && !offer && nextOfferAt && t >= nextOfferAt) {
      const estimateCents = 11000;
      offer = {
        id: uid('offer'),
        requestId: uid('urg'),
        category: demoCategory('borracheiro'),
        note: 'Pneu dianteiro furado, estou no estacionamento do mercado.',
        distanceKm: 1.8,
        tripKm: null,
        estimateCents,
        professionalNetCents: priceFor('borracheiro', estimateCents).professionalNetCents,
        expiresAt: iso(nextOfferAt + 30 * S),
        createdAt: iso(nextOfferAt),
        at: nextOfferAt,
      };
      chat.notify(
        {
          type: 'URGENT_OFFER',
          category: 'Borracheiro',
          distanceKm: 1.8,
          netCents: offer.professionalNetCents,
        },
        { screen: 'agenda' },
        nextOfferAt,
      );
      nextOfferAt = 0;
    }
  }

  on('POST', '/urgent/quote', (_m, body) => {
    const slug = str(body.categorySlug);
    const pickup = point(body.pickup);
    const dest = point(body.destination);
    if (!pickup) return fail(400, 'VALIDATION_FAILED', 'Informe o local.');
    if (requiresDestination(slug) && !dest)
      return fail(400, 'DESTINATION_REQUIRED', 'Informe para onde levar o veículo.');
    if (dest && haversineM(pickup, dest) < MIN_TRIP_M)
      return fail(
        400,
        'DESTINATION_TOO_CLOSE',
        'O destino é o mesmo lugar onde o veículo está. Escolha outro destino.',
      );
    const q = quoteFor(slug, pickup, dest);
    return q
      ? reply(200, q)
      : fail(400, 'CATEGORY_NOT_URGENT', 'Este serviço não atende chamados urgentes.');
  });
  on('POST', '/urgent', (_m, body) => {
    const slug = str(body.categorySlug);
    const pickup = point(body.pickup);
    const dest = requiresDestination(slug) ? point(body.destination) : null;
    if (!pickup) return fail(400, 'VALIDATION_FAILED', 'Informe o local.');
    const active = calls.find((c) => c.status === 'SEARCHING');
    if (active)
      return reply(409, {
        error: {
          code: 'URGENT_ALREADY_ACTIVE',
          message: 'Você já tem um chamado em andamento.',
          details: { id: active.id },
        },
      });
    const q = quoteFor(slug, pickup, dest);
    if (!q) return fail(400, 'CATEGORY_NOT_URGENT', 'Este serviço não atende chamados urgentes.');
    const t = now();
    const c: UrgentCall = {
      id: uid('urg'),
      slug,
      pickupLabel: str(body.pickupLabel) || 'Minha localização atual',
      destinationLabel: dest ? str(body.destinationLabel) || null : null,
      quote: { estimateCents: q.estimateCents, minCents: q.minCents, maxCents: q.maxCents },
      createdAt: t,
      status: 'SEARCHING',
      bookingId: null,
      pro: nearestPro(slug, pickup),
      acceptAt: t + 9 * S,
      pickup,
    };
    calls.push(c);
    return reply(201, callDto(c) as unknown as Body);
  });
  on('GET', '/urgent/([^/]+)', (m) => {
    const c = calls.find((x) => x.id === m[1]);
    return c
      ? reply(200, callDto(c) as unknown as Body)
      : fail(404, 'URGENT_NOT_FOUND', 'Chamado não encontrado.');
  });
  on('POST', '/urgent/([^/]+)/cancel', (m) => {
    const c = calls.find((x) => x.id === m[1]);
    if (!c) return fail(404, 'URGENT_NOT_FOUND', 'Chamado não encontrado.');
    if (c.status === 'SEARCHING') c.status = 'CANCELLED';
    return reply(200, callDto(c) as unknown as Body);
  });
  const presenceDto = () => ({
    online: presence.online,
    lastLocationAt: presence.online ? iso(presence.since) : null,
    urgentCategories: myPro.categories
      .map((c) => c.slug)
      .filter((slug) => categoryOf(slug)?.urgent !== undefined),
  });
  on('GET', '/pro/presence', () => reply(200, presenceDto()));
  on('PUT', '/pro/presence', (_m, body) => {
    const online = body.online === true;
    if (online && !point(body.location))
      return fail(400, 'VALIDATION_FAILED', 'Ative a localização para ficar online.');
    if (online && !presence.online) nextOfferAt = now() + 6 * S;
    if (!online) {
      offer = null;
      nextOfferAt = 0;
    }
    presence = { online, since: online ? now() : 0 };
    return reply(200, presenceDto());
  });
  on('GET', '/pro/dispatch/offers', () => {
    if (!offer) return reply(200, []);
    const { at: _at, ...dto } = offer;
    return reply(200, [dto]);
  });
  on('POST', '/pro/dispatch/offers/([^/]+)/accept', (m) => {
    if (!offer || offer.id !== m[1])
      return fail(409, 'DISPATCH_TAKEN', 'Outro profissional aceitou primeiro.');
    const b = urgentBooking(
      'PROFESSIONAL',
      null,
      'borracheiro',
      offer.estimateCents,
      now(),
      {
        pickupLabel: 'Estacionamento — Rua Augusta, 1500',
        destinationLabel: null,
      },
      {
        pickup: { lat: DEMO_CENTER.lat - 0.008, lng: DEMO_CENTER.lng + 0.006 },
        start: DEMO_CENTER,
        capCents: Math.round((offer.estimateCents * 1.15) / 100) * 100,
      },
      'Marina',
    );
    offer = null;
    nextOfferAt = 0;
    return reply(200, { bookingId: b.id });
  });
  on('POST', '/pro/dispatch/offers/([^/]+)/decline', (m) => {
    if (offer?.id === m[1]) {
      offer = null;
      nextOfferAt = now() + 20 * S;
    }
    return reply(204, null);
  });

  /** fetch-compatible entry point used by ApiClient in demo builds. */
  return async function demoFetch(
    input: string,
    init?: { method?: string; body?: unknown },
  ): Promise<Res> {
    await new Promise((r) => setTimeout(r, 180 + Math.random() * 220)); // realistic latency
    tick();
    const url = new URL(input, 'https://demo.ajeita.local');
    const path = url.pathname.replace(/^\/v1/, '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Body) : {};
    for (const [verb, re, handler] of routes) {
      const m = path.match(re);
      if (verb === method && m) return handler(m, body, url.searchParams);
    }
    return fail(404, 'NOT_FOUND', 'Recurso indisponível na demonstração.');
  };
}
