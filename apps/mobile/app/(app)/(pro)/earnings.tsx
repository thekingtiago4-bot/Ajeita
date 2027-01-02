import {
  type EarningsDto,
  formatBRL,
  normalizePixKey,
  PIX_KEY_LABEL,
  PIX_KEY_TYPES,
  type PixKeyType,
} from '@ajeita/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { ReauthPrompt } from '@/features/wallet/ReauthPrompt';
import { PAYOUT_STATUS_LABEL } from '@/features/wallet/labels';
import { useEarnings, useReauth, useWalletActions } from '@/features/wallet/useWallet';
import {
  Banner,
  Button,
  Card,
  Chip,
  ErrorState,
  ListItem,
  Screen,
  Skeleton,
  Text,
  TextField,
} from '@/ui';

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'America/Sao_Paulo',
  });

function Amount({ label, cents, hint }: { label: string; cents: number; hint: string }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1 }}>
      <View style={{ gap: t.space[1] }}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <Text variant="title2" tabular>
          {formatBRL(cents)}
        </Text>
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      </View>
    </Card>
  );
}

/** Pix key form: validated on the device with the same rule the API uses. */
function PixKeyForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (v: { pixKeyType: PixKeyType; pixKey: string; holderName: string }) => void;
  onCancel?: () => void;
}) {
  const t = useTheme();
  const [type, setType] = useState<PixKeyType>('CPF');
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const valid = normalizePixKey(type, key) !== null;
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <Text variant="title3">Chave Pix para receber</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {PIX_KEY_TYPES.map((k) => (
            <Chip
              key={k}
              label={PIX_KEY_LABEL[k]}
              selected={type === k}
              onPress={() => setType(k)}
            />
          ))}
        </View>
        <TextField
          label={PIX_KEY_LABEL[type]}
          value={key}
          onChangeText={setKey}
          onBlur={() => setTouched(true)}
          autoCapitalize="none"
          keyboardType={
            type === 'EMAIL' ? 'email-address' : type === 'RANDOM' ? 'default' : 'number-pad'
          }
          error={touched && key.length > 0 && !valid ? 'Chave inválida para este tipo.' : undefined}
        />
        <TextField
          label="Nome do titular"
          value={name}
          onChangeText={setName}
          autoComplete="name"
        />
        <Text variant="caption" tone="secondary">
          A chave precisa estar no seu nome. Ela fica guardada no meio de pagamento; no Ajeita
          aparece só mascarada.
        </Text>
        <Button
          label="Salvar chave"
          disabled={!valid || name.trim().length < 3}
          onPress={() => onSubmit({ pixKeyType: type, pixKey: key, holderName: name.trim() })}
        />
        {onCancel ? <Button label="Cancelar" variant="ghost" onPress={onCancel} /> : null}
      </View>
    </Card>
  );
}

function Body({ e }: { e: EarningsDto }) {
  const t = useTheme();
  const reauth = useReauth();
  const actions = useWalletActions();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null,
  );
  const canWithdraw = !!e.payoutAccount && e.availableCents >= e.minPayoutCents;

  const guard = (fn: (token: string) => Promise<unknown>, ok: string) => {
    setNotice(null);
    void reauth
      .run(async (token) => {
        try {
          await fn(token);
          setNotice({ tone: 'success', message: ok });
          setEditing(false);
        } catch (err) {
          if (err instanceof ApiError && err.code === 'AUTH_REAUTH_REQUIRED') throw err;
          setNotice({
            tone: 'danger',
            message: err instanceof ApiError ? err.message : 'Algo deu errado. Tente novamente.',
          });
        }
      })
      .catch(() => undefined);
  };

  return (
    <>
      <View style={{ flexDirection: 'row', gap: t.space[3] }}>
        <Amount label="Disponível" cents={e.availableCents} hint="Pronto para sacar" />
        <Amount
          label="A liberar"
          cents={e.pendingCents}
          hint={
            e.nextReleaseAt
              ? `Próxima liberação ${when(e.nextReleaseAt)}`
              : 'Libera 2 dias após a conclusão'
          }
        />
      </View>
      {e.inEscrowCents > 0 ? (
        <Banner
          tone="brand"
          icon="ShieldCheck"
          message={`${formatBRL(e.inEscrowCents)} já pagos por clientes, protegidos até eles confirmarem o serviço (ou 48 h sem contestação).`}
        />
      ) : null}

      {notice ? (
        <Banner
          tone={notice.tone === 'success' ? 'brand' : 'danger'}
          icon={notice.tone === 'success' ? 'Check' : 'Warning'}
          message={notice.message}
        />
      ) : null}
      <ReauthPrompt state={reauth} />

      {!e.payoutAccount || editing ? (
        <PixKeyForm
          onCancel={e.payoutAccount ? () => setEditing(false) : undefined}
          onSubmit={(v) => guard((token) => actions.setAccount(token, v), 'Chave Pix salva.')}
        />
      ) : (
        <Card>
          <ListItem
            icon="Key"
            title={`Pix · ${PIX_KEY_LABEL[e.payoutAccount.pixKeyType]} ${e.payoutAccount.pixKeyMasked}`}
            subtitle={e.payoutAccount.holderName}
            trailing={<Button label="Trocar" variant="ghost" onPress={() => setEditing(true)} />}
          />
        </Card>
      )}

      <Button
        label={canWithdraw ? `Sacar ${formatBRL(e.availableCents)}` : 'Sacar'}
        icon="HandCoins"
        disabled={!canWithdraw || reauth.pending}
        onPress={() =>
          guard((token) => actions.payout(token), 'Saque enviado para a sua chave Pix.')
        }
      />
      <Text variant="caption" tone="secondary">
        Saque mínimo de {formatBRL(e.minPayoutCents)}. O valor de cada serviço fica disponível 2
        dias depois da conclusão. A comissão do Ajeita já está descontada.
      </Text>

      <Text variant="title3">Movimentações</Text>
      {e.entries.length === 0 ? (
        <Text variant="bodySm" tone="secondary">
          Seus serviços concluídos aparecem aqui, com o valor líquido de cada um.
        </Text>
      ) : (
        <Card>
          {e.entries.map((x) => (
            <ListItem
              key={x.id}
              icon={
                x.kind === 'PAYOUT'
                  ? 'PaperPlaneRight'
                  : x.kind === 'PAYOUT_REVERSED'
                    ? 'Repeat'
                    : 'Check'
              }
              title={x.title}
              subtitle={when(x.at)}
              trailing={
                <Text variant="bodySm" tabular tone={x.amountCents < 0 ? 'secondary' : 'primary'}>
                  {x.amountCents < 0 ? `− ${formatBRL(-x.amountCents)}` : formatBRL(x.amountCents)}
                </Text>
              }
            />
          ))}
        </Card>
      )}
      {e.payouts.length > 0 ? (
        <>
          <Text variant="title3">Saques</Text>
          <Card>
            {e.payouts.map((p) => (
              <ListItem
                key={p.id}
                icon="PaperPlaneRight"
                title={`${formatBRL(p.amountCents)} · ${PAYOUT_STATUS_LABEL[p.status]}`}
                subtitle={`${when(p.createdAt)} · Pix ${p.pixKeyMasked}`}
              />
            ))}
          </Card>
        </>
      ) : null}
      {e.sandbox ? (
        <Banner
          tone="info"
          icon="Info"
          message="Ambiente de testes: nenhum dinheiro é transferido de verdade."
        />
      ) : null}
    </>
  );
}

export default function EarningsTab() {
  const t = useTheme();
  const q = useEarnings();
  return (
    <Screen>
      <Text variant="title1">Ganhos</Text>
      {q.isPending ? (
        <View style={{ gap: t.space[3] }}>
          <Skeleton height={96} />
          <Skeleton height={56} />
          <Skeleton height={56} />
        </View>
      ) : q.isError ? (
        <ErrorState
          message="Não foi possível carregar seus ganhos."
          onRetry={() => void q.refetch()}
        />
      ) : (
        <Body e={q.data} />
      )}
    </Screen>
  );
}
