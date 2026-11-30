import { formatBRL } from '@ajeita/shared';
import { router } from 'expo-router';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDeletePackage, usePackages, useProProfile } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  BottomBar,
  Button,
  Card,
  EmptyState,
  Icon,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

export default function PackagesScreen() {
  const t = useTheme();
  const { data, isPending } = usePackages();
  const { data: profile } = useProProfile();
  const remove = useDeletePackage();
  const nameOf = (slug: string) => profile?.categories.find((c) => c.slug === slug)?.name ?? slug;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <FlatList
        data={data ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[3],
          paddingBottom: t.space[8],
        }}
        ListHeaderComponent={
          <View style={{ gap: t.space[2], marginBottom: t.space[2] }}>
            <ScreenHeader title="Pacotes" />
            <Text tone="secondary">
              Serviços com preço fechado que o cliente contrata direto, sem esperar orçamento.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', gap: t.space[3] }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{item.title}</Text>
                <Text variant="bodySm" tone="secondary">
                  {nameOf(item.categorySlug)} · cerca de {Math.round(item.durationMin / 60) || 1}h
                </Text>
                {!item.active ? <Badge label="Pausado" /> : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: t.space[2] }}>
                <Text variant="title3" tabular>
                  {formatBRL(item.priceCents)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remover ${item.title}`}
                  hitSlop={10}
                  onPress={() => remove.mutate(item.id)}
                >
                  <Icon name="Trash" size={20} color={t.colors.textSecondary} />
                </Pressable>
              </View>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          isPending ? (
            <Skeleton height={84} radius={t.radius.lg} />
          ) : (
            <EmptyState
              icon="Package"
              title="Nenhum pacote ainda"
              body="Ex.: “Faxina completa — até 2 quartos — R$ 180”. Pacotes aumentam suas chances de ser contratado."
            />
          )
        }
      />
      <BottomBar>
        <Button
          fullWidth
          label="Criar pacote"
          icon="Plus"
          size="lg"
          onPress={() => router.push('/work/packages/new')}
        />
      </BottomBar>
    </SafeAreaView>
  );
}
