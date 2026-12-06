import { type ConversationDto, formatChatTime } from '@ajeita/shared';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar, EmptyState, ErrorState, Skeleton, Text } from '@/ui';
import { useConversationsAs } from './useMessaging';

export function ConversationList({
  role,
  emptyBody,
}: {
  role: 'CLIENT' | 'PROFESSIONAL';
  emptyBody: string;
}) {
  const t = useTheme();
  const q = useConversationsAs(role);
  useRefetchOnFocus(q.refetch);

  if (q.isPending) {
    return (
      <View style={{ gap: t.space[4], paddingTop: t.space[2] }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'center' }}>
            <Skeleton width={46} height={46} radius={23} />
            <View style={{ flex: 1, gap: t.space[2] }}>
              <Skeleton height={16} width="50%" />
              <Skeleton height={14} width="80%" />
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;

  return (
    <FlatList
      data={q.items}
      keyExtractor={(c) => c.id}
      ItemSeparatorComponent={() => (
        <View style={{ height: 1, backgroundColor: t.colors.border, marginLeft: 62 }} />
      )}
      ListEmptyComponent={<EmptyState icon="ChatCircle" title="Sem conversas" body={emptyBody} />}
      refreshControl={
        <RefreshControl
          refreshing={q.isRefetching}
          onRefresh={() => void q.refetch()}
          tintColor={t.colors.primary}
        />
      }
      renderItem={({ item }) => <ConversationRow c={item} />}
    />
  );
}

function ConversationRow({ c }: { c: ConversationDto }) {
  const t = useTheme();
  const unread = c.unreadCount > 0;
  const preview = c.lastMessage
    ? `${c.lastMessage.mine ? 'Você: ' : ''}${c.lastMessage.body}`
    : 'Nenhuma mensagem ainda';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Conversa com ${c.counterpart.name} sobre ${c.subject.title}${
        unread ? `, ${c.unreadCount} não lidas` : ''
      }`}
      onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: c.id } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.space[3],
        minHeight: 72,
        paddingVertical: t.space[3],
        backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
      })}
    >
      <Avatar
        name={c.counterpart.name}
        uri={c.counterpart.avatarUrl}
        verified={c.counterpart.verified}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: t.space[2] }}>
          <Text variant={unread ? 'bodyStrong' : 'body'} numberOfLines={1} style={{ flex: 1 }}>
            {c.counterpart.name}
          </Text>
          <Text variant="caption" tone={unread ? 'brand' : 'secondary'}>
            {formatChatTime(c.updatedAt)}
          </Text>
        </View>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {c.subject.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Text
            variant="bodySm"
            tone={unread ? 'primary' : 'secondary'}
            numberOfLines={1}
            style={{ flex: 1 }}
          >
            {preview}
          </Text>
          {unread ? <CountDot count={c.unreadCount} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export function CountDot({ count }: { count: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        minWidth: 20,
        height: 20,
        paddingHorizontal: 6,
        borderRadius: 10,
        backgroundColor: t.colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        variant="caption"
        style={{ color: t.colors.onPrimary, fontFamily: t.fontFamily.bodySemibold }}
      >
        {count > 99 ? '99+' : String(count)}
      </Text>
    </View>
  );
}
