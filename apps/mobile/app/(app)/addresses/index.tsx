import { formatAddressLine } from '@ajeita/shared';
import { router } from 'expo-router';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAddresses,
  useDeleteAddress,
  useSetDefaultAddress,
} from '@/features/addresses/useAddresses';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  BottomBar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

export default function AddressesScreen() {
  const t = useTheme();
  const { data, isPending, isError, refetch } = useAddresses();
  const setDefault = useSetDefaultAddress();
  const remove = useDeleteAddress();

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <FlatList
        data={data ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[3],
          paddingBottom: t.space[8],
        }}
        ListHeaderComponent={<ScreenHeader title="Endereços" />}
        renderItem={({ item }) => (
          <Card
            onPress={item.isDefault ? undefined : () => setDefault.mutate(item.id)}
            accessibilityLabel={`Usar ${formatAddressLine(item)}`}
          >
            <View style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'flex-start' }}>
              <Icon
                name={item.isDefault ? 'MapPin' : 'House'}
                color={item.isDefault ? t.colors.primary : t.colors.textSecondary}
                weight={item.isDefault ? 'fill' : 'regular'}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', gap: t.space[2], alignItems: 'center' }}>
                  <Text variant="bodyStrong">{item.label ?? 'Endereço'}</Text>
                  {item.isDefault ? <Badge label="Atual" tone="brand" /> : null}
                </View>
                <Text variant="bodySm" tone="secondary">
                  {formatAddressLine(item)}
                  {item.complement ? ` · ${item.complement}` : ''}
                </Text>
                <Text variant="caption" tone="secondary">
                  {item.city}/{item.state} · {item.zip}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover ${item.label ?? 'endereço'}`}
                hitSlop={10}
                onPress={() => remove.mutate(item.id)}
                style={{ padding: t.space[1] }}
              >
                <Icon name="Trash" size={20} color={t.colors.textSecondary} />
              </Pressable>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          isPending ? (
            <View style={{ gap: t.space[3] }}>
              <Skeleton height={84} radius={t.radius.lg} />
              <Skeleton height={84} radius={t.radius.lg} />
            </View>
          ) : isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : (
            <EmptyState
              icon="MapPin"
              title="Nenhum endereço salvo"
              body="Adicione onde o serviço vai acontecer para ver profissionais perto de você."
            />
          )
        }
      />
      <BottomBar>
        <Button
          label="Adicionar endereço"
          icon="Plus"
          size="lg"
          fullWidth
          onPress={() => router.push('/addresses/new')}
        />
      </BottomBar>
    </SafeAreaView>
  );
}
