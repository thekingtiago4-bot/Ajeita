import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { BRAND_LABEL } from '@/features/wallet/labels';
import { useRemoveCard, useSavedCards } from '@/features/wallet/useWallet';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

export default function CardsScreen() {
  const t = useTheme();
  const q = useSavedCards();
  const remove = useRemoveCard();
  return (
    <Screen>
      <ScreenHeader title="Pagamentos" />
      <Text variant="bodySm" tone="secondary">
        Os cartões ficam guardados no meio de pagamento certificado. O Ajeita guarda só a bandeira,
        os 4 últimos números e a validade. Para salvar um cartão, marque "Salvar este cartão" ao
        pagar.
      </Text>
      {q.isPending ? (
        <Skeleton height={56} />
      ) : q.isError ? (
        <ErrorState
          message="Não foi possível carregar seus cartões."
          onRetry={() => void q.refetch()}
        />
      ) : q.data.length === 0 ? (
        <EmptyState
          icon="CreditCard"
          title="Nenhum cartão salvo"
          body="Você pode pagar com Pix ou salvar um cartão no próximo pagamento."
        />
      ) : (
        <Card>
          {q.data.map((c) => (
            <ListItem
              key={c.id}
              icon="CreditCard"
              title={`${BRAND_LABEL[c.brand]} •••• ${c.last4}`}
              subtitle={`Validade ${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(-2)}`}
              trailing={
                <Button
                  label="Remover"
                  variant="ghost"
                  loading={remove.isPending && remove.variables === c.id}
                  onPress={() => remove.mutate(c.id)}
                />
              }
            />
          ))}
        </Card>
      )}
      {remove.isError ? (
        <Banner
          tone="danger"
          icon="Warning"
          message="Não foi possível remover o cartão. Tente novamente."
        />
      ) : null}
      <View style={{ height: t.space[2] }} />
    </Screen>
  );
}
