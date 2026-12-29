import {
  type BookingDto,
  centsFromDigits,
  type ChangeOrderDto,
  formatBRL,
  formatCentsInput,
  formatSaoPaulo,
  MAX_CHANGE_ORDER_DAYS,
  type MultiDayDto,
  STAGE_STATUS_LABEL,
  type StageDto,
  type StageStatus,
} from '@ajeita/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, type BadgeTone, Banner, Button, Card, Chip, Icon, Text, TextField } from '@/ui';
import { PaymentPicker } from '@/features/payments/PaymentPicker';
import { PixPending } from '@/features/payments/PixPending';
import { usePaymentInput } from '@/features/payments/usePaymentInput';
import { Stepper } from './MultiDayEditor';
import { useStageCommand } from './useMultiDay';

const STAGE_TONE: Record<StageStatus, BadgeTone> = {
  PENDING_PAYMENT: 'warning',
  PAID: 'brand',
  IN_PROGRESS: 'info',
  AWAITING_CONFIRMATION: 'warning',
  COMPLETED: 'success',
  DISPUTED: 'danger',
  REFUNDED: 'neutral',
  CANCELLED: 'neutral',
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
const signed = (cents: number) => (cents > 0 ? `+ ${formatBRL(cents)}` : `− ${formatBRL(-cents)}`);

/** Multi-day job on the booking screen (PRODUCT §13, DEC-037). */
export function MultiDaySection({ b }: { b: BookingDto }) {
  const t = useTheme();
  const md = b.multiDay;
  const cmd = useStageCommand(b.id);
  const payInput = usePaymentInput({ onChange: () => cmd.reset() });
  const [changeMethod, setChangeMethod] = useState(false);
  if (!md) return null;
  const pixOpen = b.viewerRole === 'CLIENT' && !!b.pendingPayment && !changeMethod;
  /** One stage, or every unpaid stage when stageId is omitted. */
  const pay = (stageId?: string) => {
    const input = payInput.build();
    if (!input) return;
    cmd.mutate({ kind: 'pay', ...input, stageId }, { onSuccess: () => setChangeMethod(false) });
  };
  const isClient = b.viewerRole === 'CLIENT';
  const unpaid = md.stages.filter((s) => s.allowedActions.includes('PAY'));
  const error =
    cmd.error instanceof ApiError
      ? cmd.error.message
      : cmd.error
        ? 'Não foi possível concluir a ação.'
        : null;
  const progress = Math.min(1, md.daysWorked / Math.max(1, md.workDays));
  const pending = md.changeOrders.find((c) => c.status === 'PROPOSED');

  return (
    <View style={{ gap: t.space[4] }}>
      <Card>
        <View style={{ gap: t.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Icon name="CalendarBlank" color={t.colors.primary} />
            <Text variant="title3" style={{ flex: 1 }}>
              {md.daysWorked > 0
                ? `Dia ${Math.min(md.daysWorked, md.workDays)} de ${md.workDays}`
                : `${md.workDays} dias de trabalho`}
            </Text>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: md.workDays, now: md.daysWorked }}
            style={{
              height: 8,
              borderRadius: t.radius.pill,
              backgroundColor: t.colors.surfaceMuted,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${progress * 100}%`,
                height: '100%',
                backgroundColor: t.colors.primary,
              }}
            />
          </View>
          <MoneySummary md={md} isClient={isClient} />
        </View>
      </Card>

      {!isClient && (md.canCheckIn || md.canCheckOut) ? (
        <Card variant="flat">
          <View style={{ gap: t.space[3] }}>
            <Text variant="bodyStrong">Diário de obra</Text>
            <Text variant="bodySm" tone="secondary">
              {md.canCheckIn
                ? 'Registre a chegada ao começar o dia. O cliente acompanha cada dia trabalhado.'
                : 'Ao terminar por hoje, registre a saída.'}
            </Text>
            <Button
              label={md.canCheckIn ? 'Registrar chegada' : 'Registrar saída'}
              icon={md.canCheckIn ? 'SignIn' : 'SignOut'}
              fullWidth
              loading={cmd.isPending}
              onPress={() => cmd.mutate({ kind: md.canCheckIn ? 'check-in' : 'check-out' })}
            />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: t.space[3] }}>
        <Text variant="title3">Etapas</Text>
        <Card padded={false}>
          {md.stages.map((s, i) => (
            <StageRow
              key={s.id}
              s={s}
              first={i === 0}
              isClient={isClient}
              busy={cmd.isPending}
              run={(c) => cmd.mutate(c)}
              pay={pixOpen || !payInput.ready ? null : pay}
            />
          ))}
        </Card>
      </View>

      {isClient && pixOpen && b.pendingPayment ? (
        <PixPending
          payment={b.pendingPayment}
          bookingId={b.id}
          onChangeMethod={() => setChangeMethod(true)}
        />
      ) : isClient && unpaid.length > 0 ? (
        <View style={{ gap: t.space[3] }}>
          <PaymentPicker state={payInput} />
          {unpaid.length > 1 ? (
            <Button
              label={`Pagar todas as etapas (${formatBRL(md.unpaidCents)})`}
              variant="secondary"
              fullWidth
              disabled={cmd.isPending || !payInput.ready}
              onPress={() => pay()}
            />
          ) : null}
          <Text variant="caption" tone="secondary">
            Cada etapa fica retida e só é liberada ao profissional quando você confirma a etapa.
          </Text>
        </View>
      ) : null}

      {pending ? (
        <PendingChange
          c={pending}
          isClient={isClient}
          busy={cmd.isPending}
          onAnswer={(approve) => cmd.mutate({ kind: 'answer', changeId: pending.id, approve })}
        />
      ) : null}
      {md.canProposeChange ? (
        <ChangeOrderForm
          stages={md.stages}
          busy={cmd.isPending}
          onSend={(input, done) => cmd.mutate({ kind: 'change', input }, { onSuccess: done })}
        />
      ) : null}
      {md.changeOrders.some((c) => c.status !== 'PROPOSED') ? (
        <View style={{ gap: t.space[2] }}>
          <Text variant="bodySmStrong">Aditivos</Text>
          {md.changeOrders
            .filter((c) => c.status !== 'PROPOSED')
            .map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: t.space[2] }}>
                <Text variant="bodySm" style={{ flex: 1 }}>
                  {c.description} · {signed(c.deltaCents)}
                </Text>
                <Badge
                  label={c.status === 'APPROVED' ? 'Aprovado' : 'Recusado'}
                  tone={c.status === 'APPROVED' ? 'success' : 'neutral'}
                />
              </View>
            ))}
        </View>
      ) : null}

      {md.sessions.length > 0 ? (
        <View style={{ gap: t.space[2] }}>
          <Text variant="bodySmStrong">Dias trabalhados</Text>
          {md.sessions.map((s) => (
            <Text key={s.day} variant="bodySm" tone="secondary">
              {dayLabel(s.day)} · {time(s.checkInAt)}
              {s.checkOutAt ? ` às ${time(s.checkOutAt)}` : ' · em andamento'}
            </Text>
          ))}
        </View>
      ) : null}
      {error ? <Banner tone="danger" icon="Warning" message={error} /> : null}
    </View>
  );
}

function MoneySummary({ md, isClient }: { md: MultiDayDto; isClient: boolean }) {
  const t = useTheme();
  const net = (pred: (s: StageDto) => boolean) =>
    md.stages.filter(pred).reduce((a, s) => a + s.professionalNetCents, 0);
  const rows: Array<[string, number]> = isClient
    ? [
        ['Pago', md.paidCents],
        ['Liberado ao profissional', md.releasedCents],
        ...(md.refundedCents > 0
          ? ([['Reembolsado', md.refundedCents]] as Array<[string, number]>)
          : []),
        ...(md.unpaidCents > 0
          ? ([['Falta pagar', md.unpaidCents]] as Array<[string, number]>)
          : []),
      ]
    : [
        ['Liberado para você', net((s) => s.status === 'COMPLETED')],
        [
          'Retido até o cliente confirmar',
          net((s) =>
            ['PAID', 'IN_PROGRESS', 'AWAITING_CONFIRMATION', 'DISPUTED'].includes(s.status),
          ),
        ],
      ];
  return (
    <View style={{ gap: t.space[1] }}>
      {rows.map(([label, cents]) => (
        <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="bodySm" tone="secondary">
            {label}
          </Text>
          <Text variant="bodySmStrong" tabular>
            {formatBRL(cents)}
          </Text>
        </View>
      ))}
    </View>
  );
}

type Run = (c: Parameters<ReturnType<typeof useStageCommand>['mutate']>[0]) => void;

function StageRow({
  s,
  first,
  isClient,
  busy,
  run,
  pay,
}: {
  s: StageDto;
  first: boolean;
  isClient: boolean;
  busy: boolean;
  run: Run;
  /** null while a Pix is open or the card form is incomplete. */
  pay: ((stageId: string) => void) | null;
}) {
  const t = useTheme();
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const has = (a: StageDto['allowedActions'][number]) => s.allowedActions.includes(a);
  return (
    <View
      style={{
        padding: t.space[4],
        gap: t.space[3],
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', gap: t.space[3] }}>
        <View style={{ flex: 1, gap: t.space[1] }}>
          <Text variant="bodyStrong">
            {s.seq}. {s.title}
          </Text>
          <Text variant="bodySm" tone="secondary">
            {s.days > 0 ? `${s.days} ${s.days === 1 ? 'dia' : 'dias'}` : 'Sem dias extras'}
            {s.fromChangeOrder ? ' · aditivo' : ''}
          </Text>
          <Badge label={STAGE_STATUS_LABEL[s.status]} tone={STAGE_TONE[s.status]} />
        </View>
        <Text variant="bodyStrong" tabular>
          {formatBRL(isClient ? s.totalCents : s.professionalNetCents)}
        </Text>
      </View>
      {s.autoReleaseAt ? (
        <Text variant="caption" tone="secondary">
          {isClient
            ? `Sem resposta, o pagamento é liberado em ${formatSaoPaulo(s.autoReleaseAt)}.`
            : `Liberação automática em ${formatSaoPaulo(s.autoReleaseAt)}, se o cliente não contestar.`}
        </Text>
      ) : null}
      {has('PAY') ? (
        <Button
          label={`Pagar etapa (${formatBRL(s.totalCents)})`}
          disabled={busy || !pay}
          accessibilityLabel={`Pagar etapa ${s.seq}: ${s.title}`}
          onPress={() => pay?.(s.id)}
        />
      ) : null}
      {has('START') ? (
        <Button
          label="Começar etapa"
          icon="Play"
          disabled={busy}
          accessibilityLabel={`Começar etapa ${s.seq}: ${s.title}`}
          onPress={() => run({ kind: 'start', stageId: s.id })}
        />
      ) : null}
      {has('DELIVER') ? (
        <Button
          label="Concluir etapa"
          icon="Check"
          disabled={busy}
          accessibilityLabel={`Concluir etapa ${s.seq}: ${s.title}`}
          onPress={() => run({ kind: 'deliver', stageId: s.id })}
        />
      ) : null}
      {has('CONFIRM') && !disputing ? (
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Confirmar etapa"
              fullWidth
              disabled={busy}
              accessibilityLabel={`Confirmar etapa ${s.seq}: ${s.title}`}
              onPress={() => run({ kind: 'confirm', stageId: s.id })}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Contestar"
              variant="secondary"
              fullWidth
              accessibilityLabel={`Contestar etapa ${s.seq}: ${s.title}`}
              onPress={() => setDisputing(true)}
            />
          </View>
        </View>
      ) : null}
      {disputing && has('DISPUTE') ? (
        <View style={{ gap: t.space[2] }}>
          <TextField
            label="O que não ficou como combinado?"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={600}
            hint="O valor desta etapa continua retido enquanto o suporte analisa. O resto do serviço segue."
            style={{ minHeight: 80, textAlignVertical: 'top' }}
          />
          <View style={{ flexDirection: 'row', gap: t.space[2] }}>
            <View style={{ flex: 1 }}>
              <Button
                label="Voltar"
                variant="ghost"
                fullWidth
                onPress={() => setDisputing(false)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Enviar contestação"
                variant="danger"
                fullWidth
                disabled={busy || reason.trim().length < 10}
                onPress={() => run({ kind: 'dispute', stageId: s.id, reason: reason.trim() })}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function PendingChange({
  c,
  isClient,
  busy,
  onAnswer,
}: {
  c: ChangeOrderDto;
  isClient: boolean;
  busy: boolean;
  onAnswer: (approve: boolean) => void;
}) {
  const t = useTheme();
  const what =
    c.deltaCents > 0
      ? `Vira uma nova etapa de ${formatBRL(c.deltaCents)}, paga antes de começar.`
      : `A etapa “${c.targetStageTitle ?? ''}” fica ${formatBRL(-c.deltaCents)} mais barata; se já estiver paga, a diferença volta para você.`;
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name="Receipt" color={t.colors.primary} />
          <Text variant="title3" style={{ flex: 1 }}>
            {isClient ? 'Aditivo para aprovar' : 'Aditivo aguardando o cliente'}
          </Text>
        </View>
        <Text>“{c.description}”</Text>
        <Text variant="bodyStrong" tabular>
          {signed(c.deltaCents)}
          {c.extraDays > 0 ? ` · + ${c.extraDays} ${c.extraDays === 1 ? 'dia' : 'dias'}` : ''}
        </Text>
        {isClient ? (
          <>
            <Text variant="bodySm" tone="secondary">
              {what} Nada muda sem a sua aprovação.
            </Text>
            <View style={{ flexDirection: 'row', gap: t.space[2] }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Recusar"
                  variant="secondary"
                  fullWidth
                  disabled={busy}
                  onPress={() => onAnswer(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Aprovar" fullWidth disabled={busy} onPress={() => onAnswer(true)} />
              </View>
            </View>
          </>
        ) : null}
      </View>
    </Card>
  );
}

function ChangeOrderForm({
  stages,
  busy,
  onSend,
}: {
  stages: StageDto[];
  busy: boolean;
  onSend: (
    input: { description: string; deltaCents: number; extraDays: number; targetStageId?: string },
    done: () => void,
  ) => void;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(true);
  const [description, setDescription] = useState('');
  const [cents, setCents] = useState(0);
  const [days, setDays] = useState(0);
  const reducible = stages.filter((s) => s.status === 'PENDING_PAYMENT' || s.status === 'PAID');
  const [target, setTarget] = useState<string | null>(null);
  if (!open)
    return (
      <Button
        label="Propor aditivo"
        icon="Plus"
        variant="secondary"
        fullWidth
        onPress={() => setOpen(true)}
      />
    );
  const valid =
    description.trim().length >= 5 &&
    cents >= 100 &&
    (more || (target !== null && reducible.length > 0));
  return (
    <Card variant="flat">
      <View style={{ gap: t.space[3] }}>
        <Text variant="bodyStrong">Propor aditivo</Text>
        <Text variant="bodySm" tone="secondary">
          Mudou o escopo, o valor ou o prazo? O cliente aprova pelo app antes de valer.
        </Text>
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <Chip label="Aumenta o valor" selected={more} onPress={() => setMore(true)} />
          {reducible.length > 0 ? (
            <Chip label="Diminui o valor" selected={!more} onPress={() => setMore(false)} />
          ) : null}
        </View>
        <TextField
          label="O que muda"
          value={description}
          onChangeText={setDescription}
          maxLength={400}
          placeholder={more ? 'Ex.: Pintar também o teto da varanda' : 'Ex.: Sem a mureta do fundo'}
        />
        <TextField
          label={more ? 'Valor a mais' : 'Valor a menos'}
          value={cents ? formatCentsInput(cents) : ''}
          onChangeText={(v) => setCents(centsFromDigits(v))}
          keyboardType="number-pad"
          placeholder="R$ 0,00"
        />
        {!more ? (
          <View style={{ gap: t.space[2] }}>
            <Text variant="bodySmStrong">Qual etapa fica mais barata</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
              {reducible.map((s) => (
                <Chip
                  key={s.id}
                  label={`${s.seq}. ${s.title}`}
                  selected={target === s.id}
                  onPress={() => setTarget(s.id)}
                />
              ))}
            </View>
          </View>
        ) : null}
        <Stepper
          label="Dias a mais"
          value={days}
          min={0}
          max={MAX_CHANGE_ORDER_DAYS}
          onChange={setDays}
        />
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <View style={{ flex: 1 }}>
            <Button label="Voltar" variant="ghost" fullWidth onPress={() => setOpen(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Enviar ao cliente"
              fullWidth
              disabled={!valid || busy}
              onPress={() =>
                onSend(
                  {
                    description: description.trim(),
                    deltaCents: more ? cents : -cents,
                    extraDays: days,
                    targetStageId: more ? undefined : (target ?? undefined),
                  },
                  () => {
                    setOpen(false);
                    setDescription('');
                    setCents(0);
                    setDays(0);
                  },
                )
              }
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
