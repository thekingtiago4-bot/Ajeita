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
  fakeCardOutcome,
  PAYMENT_FAILURES,
  type PaymentDto,
  PIX_EXPIRY_MS,
  BOOKING_AUTO_RELEASE_MS,
  cancelStages,
  canCancelStaged,
  canReduceStage,
  type ChangeOrderStatus,
  createChangeOrderSchema,
  isLiveStage,
  type MultiDayDto,
  planStages,
  STAGE_AUTO_RELEASE_MS,
  type StageAction,
  stageActionsFor,
  stagesFromJson,
  type StageStatus,
  workDayOf,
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
  type CardBrand,
  type PayoutAccountDto,
  type EarningsEntryDto,
  type PayoutDto,
  type EarningsDto,
  REAUTH_TTL_SEC,
  proBalance,
  PAYOUT_MIN_CENTS,
  PAYOUT_HOLD_MS,
  payoutAccountSchema,
  normalizePixKey,
  maskPixKey,
  formatBRL,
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

interface DemoPay {
  id: string;
  method: 'PIX' | 'CARD';
  status: PaymentDto['status'];
  amountCents: number;
  refundedCents: number;
  stageIds: string[];
  card: PaymentDto['card'];
  pix: { copyPaste: string; expiresAt: number } | null;
  createdAt: number;
}

/** Renovation categories where the demo's fictional pro proposes stages. */
const MULTI_DAY_DEMO = ['pintura', 'pedreiro'];

interface DemoMultiDayPlan {
  workDays: number;
  stages: Array<{ title: string; priceCents: number; days: number }>;
}
interface DemoStage {
  id: string;
  seq: number;
  title: string;
  days: number;
  priceCents: number;
  status: StageStatus;
  paidAt: number | null;
  startedAt: number | null;
  deliveredAt: number | null;
  fromChangeOrder: boolean;
  payment: { amountCents: number; refundedCents: number } | null;
}
/** Multi-day job (PRODUCT §13, DEC-037), same rules as the API. */
interface DemoMultiDay {
  workDays: number;
  stages: DemoStage[];
  sessions: Array<{ day: string; checkInAt: number; checkOutAt: number | null }>;
  changeOrders: Array<{
    id: string;
    status: ChangeOrderStatus;
    description: string;
    deltaCents: number;
    extraDays: number;
    targetStageId: string | null;
    createdAt: number;
    answeredAt: number | null;
  }>;
  /** Client story: the fictional pro already asked for one change order. */
  askedChange?: boolean;
}

interface Proposal {
  id: string;
  proId: string;
  priceCents: number;
  proposedStart: string;
  message: string;
  multiDay?: DemoMultiDayPlan;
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
  scheduled: Array<{
    proId: string;
    at: number;
    priceCents: number;
    message: string;
    multiDay?: DemoMultiDayPlan;
  }>;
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
  md?: DemoMultiDay;
  /** Client payments on this booking (DEC-038), same shape the API returns. */
  pays?: DemoPay[];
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
  /** Demo wallet (DEC-039): saved cards and the professional's sample earnings. */
  const wallet = {
    cards: [] as Array<{
      id: string;
      token: string;
      brand: CardBrand;
      last4: string;
      expMonth: number;
      expYear: number;
      createdAt: string;
    }>,
    account: null as PayoutAccountDto | null,
    // PRO_RECEIVABLE-like lines: credits from finished jobs, debits from payouts.
    lines: [
      {
        id: 'led-1',
        kind: 'RELEASE' as const,
        title: 'Jardinagem',
        cents: 15300,
        at: Date.now() - 5 * 86_400_000,
      },
      {
        id: 'led-2',
        kind: 'RELEASE' as const,
        title: 'Diarista',
        cents: 13600,
        at: Date.now() - 3 * 86_400_000,
      },
      {
        id: 'led-3',
        kind: 'RELEASE' as const,
        title: 'Marido de aluguel',
        cents: 10200,
        at: Date.now() - 20 * 3_600_000,
      },
    ] as Array<{
      id: string;
      kind: EarningsEntryDto['kind'];
      title: string;
      cents: number;
      at: number;
    }>,
    payouts: [] as PayoutDto[],
  };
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
          multiDay: s.multiDay,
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
      if (b.md) {
        tickMultiDay(b, t);
        continue;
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
        md: mine.multiDay ? newMultiDay(mine.multiDay, true, mine.acceptAt + 2 * S) : undefined,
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
      multiDay: p.multiDay ?? null,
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
    if (b.md) return canCancelStaged(b.status) ? ['CANCEL'] : [];
    const base = bookingActionsFor(b.status, b.role);
    const u = b.urgent;
    if (!u) return base;
    if (b.role === 'CLIENT') return u.priceChange ? [...base, 'ANSWER_PRICE'] : base;
    if (u.priceChange) return base.filter((a) => a !== 'AWAITING_CONFIRMATION');
    return b.status === 'IN_PROGRESS' && !u.finalPriceSet ? [...base, 'SET_FINAL_PRICE'] : base;
  }
  // ───── Multi-day jobs (PRODUCT §13, DEC-037) ─────

  function newMultiDay(plan: DemoMultiDayPlan, paid: boolean, paidAt = now()): DemoMultiDay {
    return {
      workDays: plan.workDays,
      stages: plan.stages.map((st, i) => ({
        id: uid('stage'),
        seq: i + 1,
        title: st.title,
        days: st.days,
        priceCents: st.priceCents,
        status: paid ? 'PAID' : 'PENDING_PAYMENT',
        paidAt: paid ? paidAt : null,
        startedAt: null,
        deliveredAt: null,
        fromChangeOrder: false,
        payment: null,
      })),
      sessions: [],
      changeOrders: [],
    };
  }
  const stageTotal = (b: Booking, st: DemoStage) =>
    priceFor(b.categorySlug, st.priceCents).totalCents;
  function stagedPrice(b: Booking) {
    const parts = (b.md?.stages ?? []).map((st) => priceFor(b.categorySlug, st.priceCents));
    const sum = (k: 'serviceCents' | 'clientFeeCents' | 'commissionCents') =>
      parts.reduce((a, x) => a + x[k], 0);
    return {
      serviceCents: sum('serviceCents'),
      clientFeeCents: sum('clientFeeCents'),
      totalCents: sum('serviceCents') + sum('clientFeeCents'),
      commissionCents: sum('commissionCents'),
      professionalNetCents: sum('serviceCents') - sum('commissionCents'),
      platformRevenueCents: sum('commissionCents') + sum('clientFeeCents'),
    };
  }
  const STAGE_OPEN: BookingStatus[] = [
    'PENDING_PAYMENT',
    'CONFIRMED',
    'IN_PROGRESS',
    'AWAITING_CONFIRMATION',
  ];
  const CHANGE_OPEN: BookingStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'];
  function multiDayDto(b: Booking, md: DemoMultiDay): MultiDayDto {
    releaseDue(b, md);
    const open = STAGE_OPEN.includes(b.status);
    const today = workDayOf(new Date(now()));
    const todaySession = md.sessions.find((x) => x.day === today);
    const running = md.stages.some((x) => x.status === 'IN_PROGRESS');
    const isPro = b.role === 'PROFESSIONAL';
    return {
      workDays: md.workDays,
      daysWorked: md.sessions.length,
      stages: md.stages.map((st) => {
        const p = priceFor(b.categorySlug, st.priceCents);
        return {
          id: st.id,
          seq: st.seq,
          title: st.title,
          days: st.days,
          status: st.status,
          serviceCents: p.serviceCents,
          totalCents: p.totalCents,
          professionalNetCents: p.professionalNetCents,
          fromChangeOrder: st.fromChangeOrder,
          deliveredAt: st.deliveredAt ? iso(st.deliveredAt) : null,
          autoReleaseAt:
            st.status === 'AWAITING_CONFIRMATION' && st.deliveredAt
              ? iso(st.deliveredAt + STAGE_AUTO_RELEASE_MS)
              : null,
          allowedActions: stageActionsFor(st, md.stages, b.role, open),
        };
      }),
      sessions: md.sessions.map((x) => ({
        day: x.day,
        checkInAt: iso(x.checkInAt),
        checkOutAt: x.checkOutAt ? iso(x.checkOutAt) : null,
      })),
      changeOrders: md.changeOrders
        .slice()
        .sort((x, y) => y.createdAt - x.createdAt)
        .map((c) => ({
          id: c.id,
          status: c.status,
          description: c.description,
          deltaCents: c.deltaCents,
          extraDays: c.extraDays,
          targetStageTitle: md.stages.find((x) => x.id === c.targetStageId)?.title ?? null,
          createdAt: iso(c.createdAt),
          answeredAt: c.answeredAt ? iso(c.answeredAt) : null,
        })),
      paidCents: md.stages.reduce((a, st) => a + (st.payment?.amountCents ?? 0), 0),
      releasedCents: md.stages
        .filter((st) => st.status === 'COMPLETED')
        .reduce((a, st) => a + stageTotal(b, st), 0),
      refundedCents: md.stages.reduce((a, st) => a + (st.payment?.refundedCents ?? 0), 0),
      unpaidCents: open
        ? md.stages
            .filter((st) => st.status === 'PENDING_PAYMENT')
            .reduce((a, st) => a + stageTotal(b, st), 0)
        : 0,
      canCheckIn: isPro && open && running && !todaySession,
      canCheckOut: isPro && open && !!todaySession && !todaySession.checkOutAt,
      canProposeChange:
        isPro &&
        CHANGE_OPEN.includes(b.status) &&
        !md.changeOrders.some((c) => c.status === 'PROPOSED') &&
        md.stages.some(isLiveStage),
    };
  }
  /** Booking status follows the stages (same steps as BookingsService.syncStaged). */
  function syncStaged(b: Booking, md: DemoMultiDay, at: number) {
    const live = md.stages.filter(isLiveStage);
    if (b.status === 'PENDING_PAYMENT' && md.stages.some((x) => x.paidAt)) {
      addEvent(b, 'CONFIRMED', at);
      b.paidAt = at;
    }
    if (
      b.status === 'CONFIRMED' &&
      live.some((x) => x.status !== 'PENDING_PAYMENT' && x.status !== 'PAID')
    )
      addEvent(b, 'IN_PROGRESS', at);
    if (
      b.status === 'IN_PROGRESS' &&
      live.length > 0 &&
      live.every((x) => ['AWAITING_CONFIRMATION', 'COMPLETED', 'DISPUTED'].includes(x.status))
    )
      addEvent(b, 'AWAITING_CONFIRMATION', at);
    if (b.status === 'AWAITING_CONFIRMATION' && live.every((x) => x.status === 'COMPLETED'))
      addEvent(b, 'COMPLETED', at);
    b.serviceCents = md.stages.reduce((a, x) => a + x.priceCents, 0);
  }
  function releaseDue(b: Booking, md: DemoMultiDay) {
    const t = now();
    let changed = false;
    for (const st of md.stages)
      if (
        st.status === 'AWAITING_CONFIRMATION' &&
        st.deliveredAt &&
        t - st.deliveredAt >= STAGE_AUTO_RELEASE_MS
      ) {
        st.status = 'COMPLETED';
        changed = true;
      }
    if (changed) syncStaged(b, md, t);
  }
  const payStage = (b: Booking, st: DemoStage, at: number) => {
    st.status = 'PAID';
    st.paidAt = at;
    st.payment = { amountCents: stageTotal(b, st), refundedCents: 0 };
  };
  /**
   * Fictional counterpart. Client story: the pro starts a paid stage 4 s later, delivers it 10 s
   * after starting, logs the day, and asks for one change order during stage 2. Pro story: the
   * client confirms each delivered stage and approves (and pays) change orders after 5 s.
   */
  function tickMultiDay(b: Booking, t: number) {
    const md = b.md;
    if (!md || !STAGE_OPEN.includes(b.status)) return;
    const proName = b.pro?.name ?? 'Profissional';
    if (b.role === 'CLIENT') {
      for (const st of md.stages) {
        if (st.status === 'IN_PROGRESS' && st.startedAt && t >= st.startedAt + 10 * S) {
          st.status = 'AWAITING_CONFIRMATION';
          st.deliveredAt = st.startedAt + 10 * S;
          const open = md.sessions.find((x) => !x.checkOutAt);
          if (open) open.checkOutAt = st.deliveredAt;
          syncStaged(b, md, st.deliveredAt);
          chat.notify(
            { type: 'STAGE_DELIVERED', proName, stage: st.title },
            { screen: 'booking', id: b.id },
            st.deliveredAt,
          );
        }
      }
      const next = md.stages.find((st) =>
        stageActionsFor(st, md.stages, 'PROFESSIONAL', true).includes('START'),
      );
      if (next && next.paidAt && t >= next.paidAt + 4 * S) {
        const at = Math.max(next.paidAt + 4 * S, t - 1);
        next.status = 'IN_PROGRESS';
        next.startedAt = at;
        const day = workDayOf(new Date(at));
        if (!md.sessions.some((x) => x.day === day))
          md.sessions.push({ day, checkInAt: at, checkOutAt: null });
        syncStaged(b, md, at);
        if (next.seq === 2 && !md.askedChange) {
          md.askedChange = true;
          const delta = Math.round((next.priceCents * 0.2) / 1000) * 1000;
          md.changeOrders.push({
            id: uid('co'),
            status: 'PROPOSED',
            description: 'Massa corrida extra na parede com infiltração',
            deltaCents: delta,
            extraDays: 1,
            targetStageId: null,
            createdAt: at,
            answeredAt: null,
          });
          chat.notify(
            { type: 'CHANGE_ORDER_PROPOSED', proName, deltaCents: delta, extraDays: 1 },
            { screen: 'booking', id: b.id },
            at,
          );
        }
      }
      return;
    }
    for (const st of md.stages)
      if (st.status === 'AWAITING_CONFIRMATION' && st.deliveredAt && t >= st.deliveredAt + 5 * S) {
        st.status = 'COMPLETED';
        syncStaged(b, md, st.deliveredAt + 5 * S);
      }
    for (const c of md.changeOrders)
      if (c.status === 'PROPOSED' && t >= c.createdAt + 5 * S) {
        const at = c.createdAt + 5 * S;
        applyChange(b, md, c, true, at);
        for (const st of md.stages) if (st.status === 'PENDING_PAYMENT') payStage(b, st, at);
        syncStaged(b, md, at);
        chat.notify(
          { type: 'CHANGE_ORDER_ANSWERED', clientName: b.clientFirstName, approved: true },
          { screen: 'booking', id: b.id },
          at,
        );
      }
  }
  function applyChange(
    b: Booking,
    md: DemoMultiDay,
    c: DemoMultiDay['changeOrders'][number],
    approve: boolean,
    at: number,
  ) {
    c.status = approve ? 'APPROVED' : 'REJECTED';
    c.answeredAt = at;
    if (!approve) return;
    if (c.deltaCents > 0)
      md.stages.push({
        id: uid('stage'),
        seq: md.stages.length + 1,
        title: `Aditivo: ${c.description.length > 44 ? `${c.description.slice(0, 43)}…` : c.description}`,
        days: c.extraDays,
        priceCents: c.deltaCents,
        status: 'PENDING_PAYMENT',
        paidAt: null,
        startedAt: null,
        deliveredAt: null,
        fromChangeOrder: true,
        payment: null,
      });
    else {
      const target = md.stages.find((x) => x.id === c.targetStageId);
      if (target) {
        const before = stageTotal(b, target);
        target.priceCents += c.deltaCents;
        if (target.payment) target.payment.refundedCents += before - stageTotal(b, target);
      }
    }
    md.workDays += c.extraDays;
  }

  // ───── Payments (DEC-038): sandbox provider in the browser ─────

  function payDto(p: DemoPay): PaymentDto {
    return {
      id: p.id,
      method: p.method,
      status: p.status,
      amountCents: p.amountCents,
      refundedCents: p.refundedCents,
      pix:
        p.status === 'PENDING' && p.pix
          ? { copyPaste: p.pix.copyPaste, expiresAt: iso(p.pix.expiresAt) }
          : null,
      card: p.card,
      sandbox: true,
      createdAt: iso(p.createdAt),
    };
  }
  function openPix(b: Booking): DemoPay | undefined {
    for (const p of b.pays ?? [])
      if (p.status === 'PENDING' && p.pix && p.pix.expiresAt <= now()) p.status = 'EXPIRED';
    return (b.pays ?? []).find((p) => p.status === 'PENDING');
  }
  /**
   * Starts a payment like the API: Pix → open code (same one on a repeated tap); card → the
   * sandbox token decides (approved / declined). Returns the captured payment, or null while a
   * Pix is open, or a failure response.
   */
  function startPayment(
    b: Booking,
    body: Body,
    amountCents: number,
    stageIds: string[],
  ): { captured: DemoPay | null } | { fail: Res } {
    b.pays ??= [];
    const method = body.method === 'CARD' ? 'CARD' : 'PIX';
    const open = openPix(b);
    if (method === 'PIX') {
      if (open && open.amountCents === amountCents && open.stageIds.join() === stageIds.join())
        return { captured: null };
      if (open) open.status = 'EXPIRED';
      const id = uid('pay');
      b.pays.push({
        id,
        method,
        status: 'PENDING',
        amountCents,
        refundedCents: 0,
        stageIds,
        card: null,
        pix: {
          copyPaste: `00020126580014br.gov.bcb.pix0136${id.slice(-12)}-demo5204000053039865802BR5914AJEITA SANDBOX6009SAO PAULO6304DEMO`,
          expiresAt: now() + PIX_EXPIRY_MS,
        },
        createdAt: now(),
      });
      return { captured: null };
    }
    const saved = body.savedCardId
      ? wallet.cards.find((c) => c.id === body.savedCardId)
      : undefined;
    if (body.savedCardId && !saved)
      return { fail: fail(404, 'CARD_NOT_FOUND', 'Cartão não encontrado.') };
    const card = fakeCardOutcome(saved ? saved.token : str(body.cardToken));
    if (!card) return { fail: fail(400, 'VALIDATION_FAILED', 'Informe o cartão.') };
    if (open) open.status = 'EXPIRED';
    const pay: DemoPay = {
      id: uid('pay'),
      method,
      status: card.outcome === 'approved' ? 'CAPTURED' : 'FAILED',
      amountCents,
      refundedCents: 0,
      stageIds,
      card: { brand: card.brand, last4: card.last4 },
      pix: null,
      createdAt: now(),
    };
    b.pays.push(pay);
    if (card.outcome !== 'approved') {
      const code = card.outcome === 'insufficient' ? 'INSUFFICIENT_FUNDS' : 'CARD_DECLINED';
      return { fail: fail(402, code, PAYMENT_FAILURES[code]) };
    }
    const save = body.saveCard as { expMonth?: number; expYear?: number } | undefined;
    if (!saved && save && !wallet.cards.some((c) => c.token === str(body.cardToken)))
      wallet.cards.unshift({
        id: uid('card'),
        token: str(body.cardToken),
        brand: card.brand,
        last4: card.last4,
        expMonth: Number(save.expMonth) || 12,
        expYear: Number(save.expYear) || 2030,
        createdAt: iso(now()),
      });
    return { captured: pay };
  }
  /** What a capture means: confirm the booking, or mark the funded stages paid. */
  function applyCapture(b: Booking, p: DemoPay) {
    const t = now();
    if (p.stageIds.length === 0) {
      if (b.status !== 'PENDING_PAYMENT') return;
      b.paidAt = t;
      addEvent(b, 'CONFIRMED', t);
      const conv = b.convId ? chat.convs.get(b.convId) : undefined;
      if (conv) chat.system(conv, PAID_NOTE);
      return;
    }
    if (!b.md) return;
    for (const st of b.md.stages)
      if (p.stageIds.includes(st.id) && st.status === 'PENDING_PAYMENT') payStage(b, st, t);
    syncStaged(b, b.md, t);
  }
  /** Cancellation: the fee stays with the professional, the rest goes back (newest payment first). */
  function refundOnCancel(b: Booking, fee: number) {
    let left =
      (b.pays ?? [])
        .filter((p) => p.status === 'CAPTURED' && p.stageIds.length === 0)
        .reduce((a, p) => a + p.amountCents - p.refundedCents, 0) - fee;
    for (const p of [...(b.pays ?? [])].reverse()) {
      if (p.status === 'PENDING') p.status = 'EXPIRED';
      if (left <= 0 || p.stageIds.length > 0) continue;
      if (p.status !== 'CAPTURED' && p.status !== 'PARTIALLY_REFUNDED') continue;
      const take = Math.min(left, p.amountCents - p.refundedCents);
      p.refundedCents += take;
      p.status = p.refundedCents === p.amountCents ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      left -= take;
    }
  }

  function bookingDto(b: Booking): BookingDto {
    const price = b.md ? stagedPrice(b) : priceFor(b.categorySlug, b.serviceCents);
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
      multiDay: b.md ? multiDayDto(b, b.md) : null,
      pendingPayment: (() => {
        if (b.role !== 'CLIENT') return null;
        const open = openPix(b);
        return open ? payDto(open) : null;
      })(),
      payments:
        b.role === 'CLIENT'
          ? (b.pays ?? [])
              .filter(
                (p) => p.status !== 'PENDING' && p.status !== 'EXPIRED' && p.status !== 'FAILED',
              )
              .map(payDto)
          : [],
      autoReleaseAt: (() => {
        if (b.md || b.status !== 'AWAITING_CONFIRMATION') return null;
        const at = [...b.events].reverse().find((e) => e.toStatus === 'AWAITING_CONFIRMATION')?.at;
        return at ? iso(Date.parse(at) + BOOKING_AUTO_RELEASE_MS) : null;
      })(),
      canMakeRecurring:
        b.role === 'CLIENT' &&
        b.status === 'COMPLETED' &&
        !b.urgent &&
        !b.md &&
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
      scheduled: near.map((p, i) => {
        if (i === 0 && MULTI_DAY_DEMO.includes(slug)) {
          // Renovation: the closest pro proposes 5 days in 3 stages (PRODUCT §13).
          const total = Math.round((ref * 6) / 1000) * 1000;
          const a = Math.round((total * 0.35) / 1000) * 1000;
          const b2 = Math.round((total * 0.45) / 1000) * 1000;
          return {
            proId: p.id,
            at: created + 4 * S,
            priceCents: total,
            message: 'Faço em 5 dias, por etapas: você paga cada etapa antes de ela começar.',
            multiDay: {
              workDays: 5,
              stages: [
                { title: 'Preparação e proteção', priceCents: a, days: 2 },
                { title: 'Pintura das paredes', priceCents: b2, days: 2 },
                { title: 'Acabamento e limpeza', priceCents: total - a - b2, days: 1 },
              ],
            },
          };
        }
        return {
          proId: p.id,
          at: created + [4, 9, 15][i]! * S,
          priceCents: Math.round((ref * (1 + i * 0.12 + 0.05)) / 500) * 500,
          message: messages[i] ?? '',
        };
      }),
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
      md: p.multiDay ? newMultiDay(p.multiDay, false) : undefined,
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
  on('POST', '/sandbox/payments/([^/]+)/pay-pix', (m) => {
    const b = bookings.find((x) => x.role === 'CLIENT' && x.pays?.some((p) => p.id === m[1]));
    const p = b?.pays?.find((x) => x.id === m[1]);
    if (!b || !p || p.method !== 'PIX')
      return fail(404, 'PAYMENT_NOT_FOUND', 'Pagamento não encontrado.');
    if (openPix(b)?.id !== p.id)
      return fail(409, 'PAYMENT_NOT_PENDING', 'Este Pix não está mais aberto.');
    p.status = 'CAPTURED';
    applyCapture(b, p);
    return reply(200, { ok: true });
  });
  on('POST', '/bookings/([^/]+)/pay', (m, body) =>
    withBooking(m[1], (b) => {
      if (b.md)
        return fail(
          409,
          'STAGED_BOOKING',
          'Este serviço é feito por etapas: use as ações de cada etapa.',
        );
      if (b.status !== 'PENDING_PAYMENT') return reply(200, bookingDto(b) as unknown as Body);
      const price = priceFor(b.categorySlug, b.serviceCents);
      const r = startPayment(b, body, price.totalCents, []);
      if ('fail' in r) return r.fail;
      if (r.captured) applyCapture(b, r.captured);
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/status', (m, body) =>
    withBooking(m[1], (b) =>
      b.md
        ? fail(
            409,
            'STAGED_BOOKING',
            'Este serviço é feito por etapas: use as ações de cada etapa.',
          )
        : move(b, body.to as BookingStatus, 'PROFESSIONAL'),
    ),
  );
  on('POST', '/bookings/([^/]+)/confirm', (m) =>
    withBooking(m[1], (b) =>
      b.md
        ? fail(
            409,
            'STAGED_BOOKING',
            'Este serviço é feito por etapas: use as ações de cada etapa.',
          )
        : move(b, 'COMPLETED', 'CLIENT'),
    ),
  );
  on('POST', '/bookings/([^/]+)/cancel', (m) =>
    withBooking(m[1], (b) => {
      if (b.md) return cancelStaged(b, b.md);
      b.cancellationFeeCents =
        b.status === 'PENDING_PAYMENT'
          ? 0
          : calculateCancellationFee({
              actor: b.role,
              mode: b.urgent ? 'URGENT' : 'SCHEDULED',
              priceCents: b.serviceCents,
              now: new Date(now()),
              scheduledStart: new Date(b.scheduledStart),
              acceptedAt: b.urgent ? new Date(b.urgent.acceptedAt) : undefined,
              enRoute: b.status === 'EN_ROUTE',
              urgentLateFeeCents: categoryOf(b.categorySlug)?.urgent?.lateCancelFeeCents,
            }).feeCents;
      b.cancelledBy = b.role;
      refundOnCancel(b, b.cancellationFeeCents);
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

  // ───── Multi-day job routes (DEC-037) ─────
  function cancelStaged(b: Booking, md: DemoMultiDay): Res {
    if (!canCancelStaged(b.status))
      return fail(409, 'BOOKING_INVALID_TRANSITION', 'Esta ação não é possível no status atual.');
    const t = now();
    const plan = cancelStages({
      stages: md.stages.map((st) => ({
        id: st.id,
        status: st.status,
        priceCents: st.priceCents,
        totalCents: stageTotal(b, st) - (st.payment?.refundedCents ?? 0),
        startedAt: st.startedAt ? new Date(st.startedAt) : null,
      })),
      actor: b.role,
      now: new Date(t),
      scheduledStart: new Date(b.scheduledStart),
    });
    for (const out of plan.stages) {
      const st = md.stages.find((x) => x.id === out.id);
      if (!st) continue;
      st.status = out.to;
      if (out.refundCents > 0 && st.payment) st.payment.refundedCents += out.refundCents;
    }
    b.cancellationFeeCents = plan.feeCents;
    b.cancelledBy = b.role;
    for (const p of b.pays ?? []) if (p.status === 'PENDING') p.status = 'EXPIRED';
    addEvent(b, 'CANCELLED', t);
    return reply(200, bookingDto(b) as unknown as Body);
  }
  const withStaged = (
    id: string | undefined,
    role: 'CLIENT' | 'PROFESSIONAL',
    fn: (b: Booking, md: DemoMultiDay) => Res,
  ) =>
    withBooking(id, (b) => {
      if (b.role !== role) return fail(404, 'BOOKING_NOT_FOUND', 'Agendamento não encontrado.');
      if (!b.md) return fail(409, 'NOT_STAGED', 'Este agendamento não é um serviço por etapas.');
      releaseDue(b, b.md);
      const r = fn(b, b.md);
      return r;
    });
  const stageAct = (
    b: Booking,
    md: DemoMultiDay,
    stageId: string | undefined,
    action: StageAction,
    apply: (st: DemoStage, t: number) => void,
  ): Res => {
    const st = md.stages.find((x) => x.id === stageId);
    if (!st) return fail(404, 'STAGE_NOT_FOUND', 'Etapa não encontrada.');
    if (!stageActionsFor(st, md.stages, b.role, STAGE_OPEN.includes(b.status)).includes(action))
      return action === 'START' && st.status === 'PAID'
        ? fail(409, 'STAGE_OUT_OF_ORDER', 'Termine a etapa anterior antes de começar esta.')
        : fail(409, 'STAGE_INVALID_STATE', 'Esta ação não é possível nesta etapa agora.');
    const t = now();
    apply(st, t);
    syncStaged(b, md, t);
    return reply(200, bookingDto(b) as unknown as Body);
  };
  on('POST', '/bookings/([^/]+)/stages/pay', (m, body) =>
    withStaged(m[1], 'CLIENT', (b, md) => {
      if (!CHANGE_OPEN.includes(b.status))
        return fail(409, 'BOOKING_INVALID_TRANSITION', 'Este serviço não aceita pagamentos agora.');
      const due = md.stages.filter(
        (st) => st.status === 'PENDING_PAYMENT' && (!body.stageId || st.id === body.stageId),
      );
      if (due.length === 0) return reply(200, bookingDto(b) as unknown as Body);
      const r = startPayment(
        b,
        body,
        due.reduce((a, st) => a + stageTotal(b, st), 0),
        due.map((st) => st.id),
      );
      if ('fail' in r) return r.fail;
      if (r.captured) applyCapture(b, r.captured);
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/stages/([^/]+)/start', (m) =>
    withStaged(m[1], 'PROFESSIONAL', (b, md) =>
      stageAct(b, md, m[2], 'START', (st, t) => {
        st.status = 'IN_PROGRESS';
        st.startedAt = t;
      }),
    ),
  );
  on('POST', '/bookings/([^/]+)/stages/([^/]+)/deliver', (m) =>
    withStaged(m[1], 'PROFESSIONAL', (b, md) =>
      stageAct(b, md, m[2], 'DELIVER', (st, t) => {
        st.status = 'AWAITING_CONFIRMATION';
        st.deliveredAt = t;
      }),
    ),
  );
  on('POST', '/bookings/([^/]+)/stages/([^/]+)/confirm', (m) =>
    withStaged(m[1], 'CLIENT', (b, md) =>
      stageAct(b, md, m[2], 'CONFIRM', (st) => {
        st.status = 'COMPLETED';
      }),
    ),
  );
  on('POST', '/bookings/([^/]+)/stages/([^/]+)/dispute', (m, body) =>
    withStaged(m[1], 'CLIENT', (b, md) => {
      if (str(body.reason).trim().length < 10)
        return fail(422, 'VALIDATION_FAILED', 'Conte o que aconteceu (mínimo 10 letras).');
      return stageAct(b, md, m[2], 'DISPUTE', (st) => {
        st.status = 'DISPUTED';
      });
    }),
  );
  on('POST', '/bookings/([^/]+)/check-in', (m) =>
    withStaged(m[1], 'PROFESSIONAL', (b, md) => {
      if (!md.stages.some((x) => x.status === 'IN_PROGRESS'))
        return fail(409, 'NO_STAGE_RUNNING', 'Comece uma etapa antes de registrar a chegada.');
      const t = now();
      const day = workDayOf(new Date(t));
      if (md.sessions.some((x) => x.day === day))
        return fail(409, 'ALREADY_CHECKED_IN', 'A chegada de hoje já foi registrada.');
      md.sessions.push({ day, checkInAt: t, checkOutAt: null });
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/check-out', (m) =>
    withStaged(m[1], 'PROFESSIONAL', (b, md) => {
      const today = md.sessions.find((x) => x.day === workDayOf(new Date(now())) && !x.checkOutAt);
      if (!today) return fail(409, 'NOT_CHECKED_IN', 'Registre a chegada de hoje antes da saída.');
      today.checkOutAt = now();
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/change-orders', (m, body) =>
    withStaged(m[1], 'PROFESSIONAL', (b, md) => {
      const parsed = createChangeOrderSchema.safeParse(body);
      if (!parsed.success)
        return fail(
          422,
          'VALIDATION_FAILED',
          parsed.error.issues[0]?.message ?? 'Dados inválidos.',
        );
      const c = parsed.data;
      if (!CHANGE_OPEN.includes(b.status))
        return fail(409, 'CHANGE_NOT_ALLOWED', 'Não é possível propor aditivo agora.');
      if (md.changeOrders.some((x) => x.status === 'PROPOSED'))
        return fail(409, 'CHANGE_PENDING', 'Já existe um aditivo aguardando o cliente.');
      if (c.deltaCents < 0) {
        const target = md.stages.find((x) => x.id === c.targetStageId);
        if (!target || !canReduceStage(target, c.deltaCents))
          return fail(
            409,
            'STAGE_NOT_REDUCIBLE',
            'Só dá para reduzir uma etapa que ainda não começou, e ela precisa continuar valendo pelo menos R$ 10.',
          );
      }
      md.changeOrders.push({
        id: uid('co'),
        status: 'PROPOSED',
        description: c.description,
        deltaCents: c.deltaCents,
        extraDays: c.extraDays,
        targetStageId: c.deltaCents < 0 ? (c.targetStageId ?? null) : null,
        createdAt: now(),
        answeredAt: null,
      });
      return reply(200, bookingDto(b) as unknown as Body);
    }),
  );
  on('POST', '/bookings/([^/]+)/change-orders/([^/]+)/answer', (m, body) =>
    withStaged(m[1], 'CLIENT', (b, md) => {
      const c = md.changeOrders.find((x) => x.id === m[2]);
      if (!c) return fail(404, 'CHANGE_NOT_FOUND', 'Aditivo não encontrado.');
      if (c.status !== 'PROPOSED')
        return fail(409, 'CHANGE_ALREADY_ANSWERED', 'Este aditivo já foi respondido.');
      const t = now();
      applyChange(b, md, c, body.approve === true, t);
      syncStaged(b, md, t);
      return reply(200, bookingDto(b) as unknown as Body);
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
  // ───── Wallet: step-up code, saved cards, earnings and payouts (DEC-039) ─────
  on('POST', '/auth/reauth/request', () => reply(202, { expiresInSec: 300, resendInSec: 60 }));
  on('POST', '/auth/reauth/verify', (_m, b) =>
    b.code === DEMO_OTP
      ? reply(200, { reauthToken: 'demo-reauth', expiresInSec: REAUTH_TTL_SEC })
      : fail(422, 'AUTH_INVALID_OTP', `Na demonstração, o código é ${DEMO_OTP}.`),
  );
  on('GET', '/me/cards', () =>
    reply(
      200,
      wallet.cards.map(({ token: _t, ...c }) => c),
    ),
  );
  on('DELETE', '/me/cards/([^/]+)', (m) => {
    const i = wallet.cards.findIndex((c) => c.id === m[1]);
    if (i < 0) return fail(404, 'CARD_NOT_FOUND', 'Cartão não encontrado.');
    wallet.cards.splice(i, 1);
    return reply(204, {});
  });
  function earningsDto(): EarningsDto {
    const t = now();
    const b = proBalance(
      wallet.lines.map((l) => ({
        direction: l.cents < 0 ? ('DEBIT' as const) : ('CREDIT' as const),
        amountCents: Math.abs(l.cents),
        createdAt: new Date(l.at),
        payoutId: l.kind === 'PAYOUT' || l.kind === 'PAYOUT_REVERSED' ? l.id : null,
      })),
      new Date(t),
    );
    return {
      availableCents: b.availableCents,
      pendingCents: b.pendingCents,
      inEscrowCents: 18700,
      paidOutCents: wallet.payouts.reduce((a, p) => a + p.amountCents, 0),
      nextReleaseAt: b.nextReleaseAt?.toISOString() ?? null,
      minPayoutCents: PAYOUT_MIN_CENTS,
      payoutAccount: wallet.account,
      entries: [...wallet.lines]
        .sort((x, y) => y.at - x.at)
        .map((l) => ({
          id: l.id,
          kind: l.kind,
          amountCents: l.cents,
          title: l.title,
          bookingId: null,
          at: iso(l.at),
          availableAt: l.kind === 'RELEASE' ? iso(l.at + PAYOUT_HOLD_MS) : null,
        })),
      payouts: wallet.payouts,
      sandbox: true,
    };
  }
  on('GET', '/pro/earnings', () => reply(200, earningsDto() as unknown as Body));
  on('PUT', '/pro/payout-account', (_m, b) => {
    const parsed = payoutAccountSchema.safeParse(b);
    if (!parsed.success)
      return fail(400, 'VALIDATION_FAILED', 'Chave Pix inválida para o tipo escolhido.');
    const key = normalizePixKey(parsed.data.pixKeyType, parsed.data.pixKey) ?? '';
    wallet.account = {
      pixKeyType: parsed.data.pixKeyType,
      pixKeyMasked: maskPixKey(parsed.data.pixKeyType, key),
      holderName: parsed.data.holderName,
      updatedAt: iso(now()),
    };
    return reply(200, wallet.account as unknown as Body);
  });
  on('POST', '/pro/payouts', () => {
    const e = earningsDto();
    if (!wallet.account)
      return fail(409, 'PAYOUT_ACCOUNT_REQUIRED', 'Cadastre sua chave Pix para receber.');
    if (e.availableCents < PAYOUT_MIN_CENTS)
      return fail(422, 'PAYOUT_BELOW_MINIMUM', `O saque mínimo é ${formatBRL(PAYOUT_MIN_CENTS)}.`);
    const p: PayoutDto = {
      id: uid('payout'),
      amountCents: e.availableCents,
      status: 'PAID',
      pixKeyMasked: wallet.account.pixKeyMasked,
      createdAt: iso(now()),
      paidAt: iso(now()),
    };
    wallet.payouts.unshift(p);
    wallet.lines.push({
      id: p.id,
      kind: 'PAYOUT',
      title: 'Saque via Pix',
      cents: -p.amountCents,
      at: now(),
    });
    return reply(201, p as unknown as Body);
  });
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
      multiDay: (() => {
        const md = b.multiDay as { workDays?: unknown; stages?: unknown } | undefined;
        if (!md || typeof md.workDays !== 'number') return undefined;
        const stages = stagesFromJson(md.stages);
        const planned = planStages(Number(b.priceCents), {
          workDays: md.workDays,
          stages: stages ?? undefined,
        });
        return planned.ok && planned.stages
          ? { workDays: md.workDays, stages: planned.stages }
          : undefined;
      })(),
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
