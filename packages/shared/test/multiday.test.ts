import { describe, expect, it } from 'vitest';
import {
  cancelStages,
  canCancelStaged,
  canReduceStage,
  createChangeOrderSchema,
  createProposalSchema,
  planStages,
  stageActionsFor,
  type StageStatus,
  workDayOf,
} from '../src/index.js';

const stages = (...st: StageStatus[]) => st.map((status, i) => ({ seq: i + 1, status }));

describe('multi-day services', () => {
  it('a one-day proposal stays a regular booking; several days without stages become one stage', () => {
    expect(planStages(30000, undefined)).toEqual({ ok: true, stages: null });
    expect(planStages(30000, { workDays: 1 })).toEqual({ ok: true, stages: null });
    expect(planStages(90000, { workDays: 3 })).toEqual({
      ok: true,
      stages: [{ title: 'Serviço completo', priceCents: 90000, days: 3 }],
    });
  });

  it('stages must add up to the total price and the number of days', () => {
    const ok = planStages(150000, {
      workDays: 5,
      stages: [
        { title: 'Preparação e massa', priceCents: 50000, days: 2 },
        { title: 'Pintura', priceCents: 100000, days: 3 },
      ],
    });
    expect(ok.ok && ok.stages).toHaveLength(2);
    expect(
      planStages(150000, {
        workDays: 5,
        stages: [
          { title: 'A', priceCents: 50000, days: 2 },
          { title: 'B', priceCents: 90000, days: 3 },
        ],
      }),
    ).toMatchObject({ ok: false, code: 'STAGES_TOTAL_MISMATCH' });
    expect(
      planStages(150000, {
        workDays: 4,
        stages: [
          { title: 'A', priceCents: 50000, days: 2 },
          { title: 'B', priceCents: 100000, days: 3 },
        ],
      }),
    ).toMatchObject({ ok: false, code: 'STAGES_DAYS_MISMATCH' });
    expect(
      planStages(150000, { workDays: 5, stages: [{ title: 'Tudo', priceCents: 150000, days: 5 }] }),
    ).toMatchObject({ ok: false, code: 'STAGES_TOO_FEW' });
    expect(
      createProposalSchema.safeParse({
        priceCents: 150000,
        proposedStart: '2027-01-10T12:00:00.000Z',
        multiDay: { workDays: 61 },
      }).success,
    ).toBe(false);
  });

  it('stages run in order: pay first, start only after the earlier stage is delivered', () => {
    const all = stages('PAID', 'PAID', 'PENDING_PAYMENT');
    expect(stageActionsFor(all[0]!, all, 'PROFESSIONAL', true)).toEqual(['START']);
    expect(stageActionsFor(all[1]!, all, 'PROFESSIONAL', true)).toEqual([]);
    expect(stageActionsFor(all[2]!, all, 'CLIENT', true)).toEqual(['PAY']);
    const running = stages('IN_PROGRESS', 'PAID');
    expect(stageActionsFor(running[0]!, running, 'PROFESSIONAL', true)).toEqual(['DELIVER']);
    expect(stageActionsFor(running[1]!, running, 'PROFESSIONAL', true)).toEqual([]);
    const delivered = stages('AWAITING_CONFIRMATION', 'PAID');
    expect(stageActionsFor(delivered[0]!, delivered, 'CLIENT', true)).toEqual([
      'CONFIRM',
      'DISPUTE',
    ]);
    // A disputed stage does not block the rest of the job.
    const disputed = stages('DISPUTED', 'PAID');
    expect(stageActionsFor(disputed[1]!, disputed, 'PROFESSIONAL', true)).toEqual(['START']);
    expect(stageActionsFor(all[0]!, all, 'PROFESSIONAL', false)).toEqual([]);
  });

  it('cancellation is proportional: done is paid, untouched is refunded, fee only on the running stage', () => {
    const now = new Date('2027-01-12T15:00:00Z');
    const base = {
      now,
      scheduledStart: new Date('2027-01-10T12:00:00Z'),
      stages: [
        {
          id: 'a',
          status: 'COMPLETED' as const,
          priceCents: 50000,
          totalCents: 52500,
          startedAt: now,
        },
        {
          id: 'b',
          status: 'IN_PROGRESS' as const,
          priceCents: 60000,
          totalCents: 63000,
          startedAt: new Date('2027-01-12T11:00:00Z'),
        },
        { id: 'c', status: 'PAID' as const, priceCents: 40000, totalCents: 42000, startedAt: null },
        {
          id: 'd',
          status: 'PENDING_PAYMENT' as const,
          priceCents: 30000,
          totalCents: 31500,
          startedAt: null,
        },
      ],
    };
    const r = cancelStages({ ...base, actor: 'CLIENT' });
    expect(r.stages.map((s) => s.to)).toEqual(['COMPLETED', 'REFUNDED', 'REFUNDED', 'CANCELLED']);
    expect(r.stages[1]!.feeCents).toBe(12000); // 20 % of the running stage
    expect(r.stages[2]!).toMatchObject({ refundCents: 42000, feeCents: 0 });
    expect(r).toMatchObject({ feeCents: 12000, refundCents: 63000 - 12000 + 42000 });
    const byPro = cancelStages({ ...base, actor: 'PROFESSIONAL' });
    expect(byPro.feeCents).toBe(0);
    expect(byPro.refundCents).toBe(63000 + 42000);
  });

  it('before anything started, only the first paid stage follows the usual 2-hour rule', () => {
    const scheduledStart = new Date('2027-01-10T12:00:00Z');
    const paid = [
      { id: 'a', status: 'PAID' as const, priceCents: 50000, totalCents: 52500, startedAt: null },
      { id: 'b', status: 'PAID' as const, priceCents: 50000, totalCents: 52500, startedAt: null },
    ];
    const early = cancelStages({
      stages: paid,
      actor: 'CLIENT',
      scheduledStart,
      now: new Date('2027-01-09T12:00:00Z'),
    });
    expect(early.feeCents).toBe(0);
    const late = cancelStages({
      stages: paid,
      actor: 'CLIENT',
      scheduledStart,
      now: new Date('2027-01-10T11:00:00Z'),
    });
    expect(late.stages.map((s) => s.feeCents)).toEqual([10000, 0]);
  });

  it('change orders: more scope is a new stage; less scope needs a stage not started', () => {
    expect(
      createChangeOrderSchema.safeParse({ description: 'Pintar também o teto', deltaCents: 30000 })
        .success,
    ).toBe(true);
    expect(
      createChangeOrderSchema.safeParse({ description: 'Sem a varanda', deltaCents: -20000 })
        .success,
    ).toBe(false);
    expect(
      createChangeOrderSchema.safeParse({ description: 'Nada muda', deltaCents: 0 }).success,
    ).toBe(false);
    expect(canReduceStage({ status: 'PAID', priceCents: 40000 }, -20000)).toBe(true);
    expect(canReduceStage({ status: 'IN_PROGRESS', priceCents: 40000 }, -20000)).toBe(false);
    expect(canReduceStage({ status: 'PENDING_PAYMENT', priceCents: 15000 }, -14500)).toBe(false);
  });

  it('a multi-day job can be cancelled mid-work, but not once everything is delivered', () => {
    expect(canCancelStaged('IN_PROGRESS')).toBe(true);
    expect(canCancelStaged('CONFIRMED')).toBe(true);
    expect(canCancelStaged('AWAITING_CONFIRMATION')).toBe(false);
    expect(canCancelStaged('COMPLETED')).toBe(false);
  });

  it('work day is the São Paulo date', () => {
    expect(workDayOf(new Date('2027-01-13T01:30:00Z'))).toBe('2027-01-12');
    expect(workDayOf(new Date('2027-01-13T03:30:00Z'))).toBe('2027-01-13');
  });
});
