import { HttpStatus, Injectable } from '@nestjs/common';
import {
  createProposalSchema,
  formatBRL,
  formatSaoPaulo,
  createServiceRequestSchema,
  MAX_PROPOSALS_PER_REQUEST,
  MIN_LEAD_TIME_MS,
  multiDaySummary,
  planStages,
  stagesFromJson,
  type OpportunityDto,
  PROPOSAL_TTL_MS,
  type ProposalDto,
  publicDistanceKm,
  REQUEST_TTL_MS,
  type ServiceRequestDto,
} from '@ajeita/shared';
import { Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { BookingsService } from './bookings.service.js';
import { approvedProfessional } from './pro-guard.js';

type CreateRequest = z.output<typeof createServiceRequestSchema>;
type CreateProposal = z.output<typeof createProposalSchema>;

const notFound = () =>
  new AppError('REQUEST_NOT_FOUND', 'Pedido não encontrado.', HttpStatus.NOT_FOUND);

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Tell approved professionals whose area covers the request (closest 30). Best effort. */
  private async announce(requestId: string): Promise<void> {
    const rows = await this.prisma.db.$queryRaw<
      Array<{ user_id: string; name: string; district: string | null }>
    >`
      SELECT p.user_id, c.name, a.district
      FROM service_requests r
      JOIN service_categories c ON c.id = r.category_id
      LEFT JOIN addresses a ON a.id = r.address_id
      JOIN professional_categories pc ON pc.category_id = r.category_id
      JOIN professional_profiles p ON p.id = pc.professional_id AND p.status = 'APPROVED'
      WHERE r.id = ${requestId}::uuid AND p.user_id <> r.client_id
        AND ST_DWithin(r.location, p.base_location, p.service_radius_m)
      ORDER BY ST_Distance(r.location, p.base_location)
      LIMIT 30`;
    for (const r of rows) {
      this.realtime.emitToUser(r.user_id, 'opportunity.new', { requestId });
      await this.notifications.notify(
        r.user_id,
        { type: 'REQUEST_NEW_OPPORTUNITY', category: r.name, district: r.district },
        { screen: 'opportunity', id: requestId },
      );
    }
  }

  // ───── Client side ─────

  async create(clientId: string, input: CreateRequest): Promise<ServiceRequestDto> {
    const db = this.prisma.db;
    const category = await db.serviceCategory.findFirst({
      where: { slug: input.categorySlug, active: true },
    });
    if (!category)
      throw new AppError('CATEGORY_NOT_FOUND', 'Serviço indisponível.', HttpStatus.BAD_REQUEST);
    const start = Date.parse(input.preferredStart);
    const end = Date.parse(input.preferredEnd);
    if (end < Date.now() + MIN_LEAD_TIME_MS) {
      throw new AppError(
        'REQUEST_WINDOW_PAST',
        'Escolha datas a partir de daqui a 2 horas.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (end - start > 30 * 86_400_000) {
      throw new AppError(
        'REQUEST_WINDOW_TOO_LONG',
        'A janela pode ter no máximo 30 dias.',
        HttpStatus.BAD_REQUEST,
      );
    }
    // Location comes from the client's own address (ownership enforced in the WHERE).
    const inserted = await db.$queryRaw<Array<{ id: string }>>`
      INSERT INTO service_requests (id, client_id, category_id, mode, title, description, address_id, location,
        preferred_start, preferred_end, budget_hint_cents, status, max_proposals, expires_at, updated_at)
      SELECT gen_random_uuid(), ${clientId}::uuid, ${category.id}::uuid, 'SCHEDULED', ${input.title}, ${input.description},
        a.id, a.location, ${new Date(start)}, ${new Date(end)}, ${input.budgetHintCents ?? null}, 'OPEN',
        ${MAX_PROPOSALS_PER_REQUEST}, ${new Date(Math.min(end, Date.now() + REQUEST_TTL_MS))}, now()
      FROM addresses a WHERE a.id = ${input.addressId}::uuid AND a.user_id = ${clientId}::uuid AND a.location IS NOT NULL
      RETURNING id`;
    const id = inserted[0]?.id;
    if (!id) {
      const owned = await db.address.findFirst({
        where: { id: input.addressId, userId: clientId },
        select: { id: true },
      });
      throw owned
        ? new AppError(
            'ADDRESS_NO_LOCATION',
            'Este endereço não tem localização. Edite-o usando sua localização atual.',
            HttpStatus.UNPROCESSABLE_ENTITY,
          )
        : new AppError('ADDRESS_NOT_FOUND', 'Endereço não encontrado.', HttpStatus.NOT_FOUND);
    }
    await this.announce(id);
    return this.getForClient(clientId, id);
  }

  async listMine(clientId: string): Promise<ServiceRequestDto[]> {
    const rows = await this.prisma.db.serviceRequest.findMany({
      where: { clientId, mode: 'SCHEDULED' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true },
    });
    return Promise.all(rows.map((r) => this.getForClient(clientId, r.id)));
  }

  async getForClient(clientId: string, id: string): Promise<ServiceRequestDto> {
    const r = await this.prisma.db.serviceRequest.findFirst({
      where: { id, clientId, mode: 'SCHEDULED' },
      select: {
        id: true,
        status: true,
        title: true,
        description: true,
        preferredStart: true,
        preferredEnd: true,
        maxProposals: true,
        expiresAt: true,
        createdAt: true,
        category: { select: { slug: true, name: true, icon: true } },
        address: { select: { street: true, number: true, district: true, city: true } },
        bookings: { select: { id: true }, take: 1, orderBy: { createdAt: 'desc' } },
        conversations: { select: { id: true, professionalId: true } },
        proposals: {
          where: { status: { in: ['SENT', 'ACCEPTED'] } },
          orderBy: { priceCents: 'asc' },
          select: {
            id: true,
            status: true,
            priceCents: true,
            proposedStart: true,
            message: true,
            workDays: true,
            stages: true,
            expiresAt: true,
            createdAt: true,
            professional: {
              select: {
                id: true,
                displayName: true,
                verifiedAt: true,
                ratingSum: true,
                ratingCount: true,
                completedJobs: true,
                userId: true,
                user: { select: { avatarUrl: true } },
              },
            },
          },
        },
      },
    });
    if (!r) throw notFound();
    const now = Date.now();
    const status = r.status === 'OPEN' && r.expiresAt.getTime() <= now ? 'EXPIRED' : r.status;
    const proposals: ProposalDto[] = r.proposals.map((p) => ({
      id: p.id,
      status: p.status === 'SENT' && p.expiresAt.getTime() <= now ? 'EXPIRED' : p.status,
      priceCents: p.priceCents,
      proposedStart: p.proposedStart.toISOString(),
      message: p.message,
      expiresAt: p.expiresAt.toISOString(),
      createdAt: p.createdAt.toISOString(),
      multiDay: (() => {
        const stages = stagesFromJson(p.stages);
        return p.workDays > 1 || stages ? { workDays: p.workDays, stages: stages ?? [] } : null;
      })(),
      conversationId:
        r.conversations.find((c) => c.professionalId === p.professional.userId)?.id ?? null,
      professional: {
        id: p.professional.id,
        displayName: p.professional.displayName,
        avatarUrl: p.professional.user.avatarUrl,
        verified: p.professional.verifiedAt !== null,
        ratingSum: p.professional.ratingSum,
        ratingCount: p.professional.ratingCount,
        completedJobs: p.professional.completedJobs,
      },
    }));
    return {
      id: r.id,
      status,
      category: r.category,
      title: r.title,
      description: r.description,
      preferredStart: r.preferredStart?.toISOString() ?? r.createdAt.toISOString(),
      preferredEnd: r.preferredEnd?.toISOString() ?? r.expiresAt.toISOString(),
      address: r.address,
      proposalCount: proposals.length,
      maxProposals: r.maxProposals,
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      bookingId: r.bookings[0]?.id ?? null,
      proposals,
    };
  }

  async cancel(clientId: string, id: string): Promise<ServiceRequestDto> {
    const db = this.prisma.db;
    await db.$transaction(async (tx) => {
      const res = await tx.serviceRequest.updateMany({
        where: { id, clientId, mode: 'SCHEDULED', status: { in: ['OPEN', 'PROPOSALS_CLOSED'] } },
        data: { status: 'CANCELLED' },
      });
      if (res.count !== 1) {
        const exists = await tx.serviceRequest.findFirst({
          where: { id, clientId, mode: 'SCHEDULED' },
          select: { id: true },
        });
        if (!exists) throw notFound();
        throw new AppError(
          'REQUEST_NOT_CANCELLABLE',
          'Este pedido não pode mais ser cancelado.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.proposal.updateMany({
        where: { requestId: id, status: 'SENT' },
        data: { status: 'DECLINED' },
      });
    });
    return this.getForClient(clientId, id);
  }

  /** Accepting a proposal books it atomically: exactly one proposal can win (DEC-027). */
  async acceptProposal(clientId: string, proposalId: string): Promise<{ bookingId: string }> {
    const db = this.prisma.db;
    const result = await db.$transaction(async (tx) => {
      const p = await tx.proposal.findUnique({
        where: { id: proposalId },
        select: {
          id: true,
          status: true,
          expiresAt: true,
          priceCents: true,
          proposedStart: true,
          professionalId: true,
          requestId: true,
          workDays: true,
          stages: true,
          request: { select: { clientId: true, categoryId: true, addressId: true, title: true } },
          professional: { select: { status: true, proPlanUntil: true, userId: true } },
        },
      });
      if (!p || p.request.clientId !== clientId)
        throw new AppError('PROPOSAL_NOT_FOUND', 'Proposta não encontrada.', HttpStatus.NOT_FOUND);
      if (p.status !== 'SENT' || p.expiresAt.getTime() <= Date.now()) {
        throw new AppError(
          'PROPOSAL_UNAVAILABLE',
          'Esta proposta não está mais disponível.',
          HttpStatus.CONFLICT,
        );
      }
      if (p.professional.status !== 'APPROVED') {
        throw new AppError(
          'PROPOSAL_UNAVAILABLE',
          'Este profissional não está atendendo no momento.',
          HttpStatus.CONFLICT,
        );
      }
      const won = await tx.serviceRequest.updateMany({
        where: {
          id: p.requestId,
          status: { in: ['OPEN', 'PROPOSALS_CLOSED'] },
          expiresAt: { gt: new Date() },
        },
        data: { status: 'BOOKED' },
      });
      if (won.count !== 1)
        throw new AppError(
          'REQUEST_ALREADY_BOOKED',
          'Este pedido já foi fechado.',
          HttpStatus.CONFLICT,
        );
      await tx.proposal.update({ where: { id: p.id }, data: { status: 'ACCEPTED' } });
      await tx.proposal.updateMany({
        where: { requestId: p.requestId, status: 'SENT', id: { not: p.id } },
        data: { status: 'DECLINED' },
      });

      const bookingId = await this.bookings.insertBooking(tx, {
        clientId,
        professionalId: p.professionalId,
        categoryId: p.request.categoryId,
        requestId: p.requestId,
        proposalId: p.id,
        packageId: null,
        addressId: p.request.addressId,
        locationFromRequest: true,
        scheduledStart: p.proposedStart,
        serviceCents: p.priceCents,
        proPlan: !!p.professional.proPlanUntil && p.professional.proPlanUntil > new Date(),
      });
      const planned = planStages(p.priceCents, {
        workDays: p.workDays,
        stages: stagesFromJson(p.stages) ?? undefined,
      });
      if (planned.ok && planned.stages)
        await this.bookings.attachStages(tx, bookingId, p.workDays, planned.stages, {
          proPlan: !!p.professional.proPlanUntil && p.professional.proPlanUntil > new Date(),
        });
      return { bookingId, proUserId: p.professional.userId, title: p.request.title };
    });
    const client = await db.user.findUnique({ where: { id: clientId }, select: { name: true } });
    this.realtime.emitToUser(result.proUserId, 'booking.updated', { bookingId: result.bookingId });
    await this.notifications.notify(
      result.proUserId,
      {
        type: 'PROPOSAL_ACCEPTED',
        clientName: client?.name?.split(' ')[0] ?? 'Um cliente',
        title: result.title,
      },
      { screen: 'booking', id: result.bookingId },
    );
    return { bookingId: result.bookingId };
  }

  // ───── Professional side ─────

  async opportunities(userId: string, onlyId?: string): Promise<OpportunityDto[]> {
    const pro = await approvedProfessional(this.prisma, userId);
    const only = onlyId ? Prisma.sql`AND r.id = ${onlyId}::uuid` : Prisma.empty;
    const rows = await this.prisma.db.$queryRaw<
      Array<{
        id: string;
        title: string;
        description: string;
        preferred_start: Date | null;
        preferred_end: Date | null;
        budget_hint_cents: number | null;
        created_at: Date;
        max_proposals: number;
        slug: string;
        name: string;
        icon: string;
        commission_bps: number;
        district: string | null;
        city: string | null;
        client_name: string | null;
        distance_m: number;
        proposal_count: bigint;
        my_id: string | null;
        my_status: ProposalDto['status'] | null;
        my_price: number | null;
        my_start: Date | null;
        conv_id: string | null;
      }>
    >`
      SELECT r.id, r.title, r.description, r.preferred_start, r.preferred_end, r.budget_hint_cents, r.created_at,
             r.max_proposals, c.slug, c.name, c.icon, c.commission_bps, a.district, a.city, u.name AS client_name,
             ST_Distance(r.location, p.base_location) AS distance_m,
             (SELECT count(*) FROM proposals x WHERE x.request_id = r.id AND x.status IN ('SENT', 'ACCEPTED')) AS proposal_count,
             mp.id AS my_id, mp.status AS my_status, mp.price_cents AS my_price, mp.proposed_start AS my_start,
             (SELECT cv.id FROM conversations cv WHERE cv.request_id = r.id AND cv.professional_id = p.user_id) AS conv_id
      FROM professional_profiles p
      JOIN professional_categories pc ON pc.professional_id = p.id
      JOIN service_requests r ON r.category_id = pc.category_id
      JOIN service_categories c ON c.id = r.category_id
      JOIN users u ON u.id = r.client_id
      LEFT JOIN addresses a ON a.id = r.address_id
      LEFT JOIN proposals mp ON mp.request_id = r.id AND mp.professional_id = p.id
      WHERE p.id = ${pro.id}::uuid
        AND r.mode = 'SCHEDULED'
        AND r.client_id <> p.user_id
        AND r.expires_at > now()
        AND (r.status = 'OPEN' OR (mp.id IS NOT NULL AND r.status IN ('PROPOSALS_CLOSED', 'BOOKED')))
        AND ST_DWithin(r.location, p.base_location, p.service_radius_m)
        ${only}
      ORDER BY r.created_at DESC
      LIMIT 50`;
    return rows.map((r) => ({
      id: r.id,
      category: { slug: r.slug, name: r.name, icon: r.icon },
      title: r.title,
      description: r.description,
      district: r.district,
      city: r.city,
      distanceKm: publicDistanceKm(r.distance_m),
      preferredStart: (r.preferred_start ?? r.created_at).toISOString(),
      preferredEnd: (r.preferred_end ?? r.created_at).toISOString(),
      budgetHintCents: r.budget_hint_cents,
      proposalCount: Number(r.proposal_count),
      maxProposals: r.max_proposals,
      clientFirstName: r.client_name?.split(' ')[0] ?? 'Cliente',
      createdAt: r.created_at.toISOString(),
      myProposal: r.my_id
        ? {
            id: r.my_id,
            status: r.my_status ?? 'SENT',
            priceCents: r.my_price ?? 0,
            proposedStart: (r.my_start ?? r.created_at).toISOString(),
            conversationId: r.conv_id,
          }
        : null,
      commissionBps: r.commission_bps,
    }));
  }

  async opportunity(userId: string, requestId: string): Promise<OpportunityDto> {
    const [o] = await this.opportunities(userId, requestId);
    if (!o) throw notFound();
    return o;
  }

  async propose(userId: string, requestId: string, input: CreateProposal): Promise<OpportunityDto> {
    const pro = await approvedProfessional(this.prisma, userId);
    // Visibility = eligibility: same query the professional sees (category, radius, not own, open).
    const visible = await this.opportunities(userId, requestId);
    const o = visible[0];
    if (!o) throw notFound();
    if (o.myProposal)
      throw new AppError(
        'PROPOSAL_EXISTS',
        'Você já enviou uma proposta para este pedido.',
        HttpStatus.CONFLICT,
      );
    const planned = planStages(input.priceCents, input.multiDay);
    if (!planned.ok) throw new AppError(planned.code, planned.message, HttpStatus.BAD_REQUEST);
    const start = Date.parse(input.proposedStart);
    if (start < Date.now() + MIN_LEAD_TIME_MS) {
      throw new AppError(
        'PROPOSAL_TOO_SOON',
        'Proponha um horário a partir de daqui a 2 horas.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const db = this.prisma.db;
    await db.$transaction(async (tx) => {
      // Serialize proposals per request so the 5-proposal cap holds under concurrency.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'req:' + requestId}))`;
      const req = await tx.serviceRequest.findUniqueOrThrow({
        where: { id: requestId },
        select: { status: true, maxProposals: true },
      });
      const count = await tx.proposal.count({
        where: { requestId, status: { in: ['SENT', 'ACCEPTED'] } },
      });
      if (req.status !== 'OPEN' || count >= req.maxProposals) {
        throw new AppError(
          'REQUEST_FULL',
          'Este pedido já recebeu o máximo de propostas.',
          HttpStatus.CONFLICT,
        );
      }
      try {
        await tx.proposal.create({
          data: {
            requestId,
            professionalId: pro.id,
            priceCents: input.priceCents,
            proposedStart: new Date(start),
            message: input.message ?? null,
            workDays: planned.stages ? (input.multiDay?.workDays ?? 1) : 1,
            stages: planned.stages ?? Prisma.DbNull,
            expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS),
          },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new AppError(
            'PROPOSAL_EXISTS',
            'Você já enviou uma proposta para este pedido.',
            HttpStatus.CONFLICT,
          );
        }
        throw e;
      }
      if (count + 1 >= req.maxProposals) {
        await tx.serviceRequest.update({
          where: { id: requestId },
          data: { status: 'PROPOSALS_CLOSED' },
        });
      }
    });
    // Open the chat for this pair, log the proposal in it and tell the client.
    const req = await db.serviceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: { clientId: true, title: true },
    });
    const proName = await db.professionalProfile.findUniqueOrThrow({
      where: { userId },
      select: { displayName: true },
    });
    const convId = await this.conversations.ensureForRequest(requestId, req.clientId, userId);
    await this.conversations.system(
      convId,
      `Proposta enviada: ${formatBRL(input.priceCents)} · ${formatSaoPaulo(input.proposedStart)}${
        planned.stages
          ? ` · ${multiDaySummary(input.multiDay?.workDays ?? 1, planned.stages.length)}`
          : ''
      }`,
    );
    this.realtime.emitToUser(req.clientId, 'request.updated', { requestId });
    await this.notifications.notify(
      req.clientId,
      {
        type: 'PROPOSAL_RECEIVED',
        proName: proName.displayName,
        priceCents: input.priceCents,
        title: req.title,
      },
      { screen: 'request', id: requestId },
    );
    return this.opportunity(userId, requestId);
  }

  async withdraw(userId: string, proposalId: string): Promise<void> {
    const pro = await approvedProfessional(this.prisma, userId);
    const db = this.prisma.db;
    await db.$transaction(async (tx) => {
      const p = await tx.proposal.findFirst({
        where: { id: proposalId, professionalId: pro.id },
        select: { requestId: true, status: true },
      });
      if (!p)
        throw new AppError('PROPOSAL_NOT_FOUND', 'Proposta não encontrada.', HttpStatus.NOT_FOUND);
      const res = await tx.proposal.updateMany({
        where: { id: proposalId, status: 'SENT' },
        data: { status: 'WITHDRAWN' },
      });
      if (res.count !== 1)
        throw new AppError(
          'PROPOSAL_UNAVAILABLE',
          'Esta proposta não pode mais ser retirada.',
          HttpStatus.CONFLICT,
        );
      await tx.serviceRequest.updateMany({
        where: { id: p.requestId, status: 'PROPOSALS_CLOSED' },
        data: { status: 'OPEN' },
      });
    });
  }
}
