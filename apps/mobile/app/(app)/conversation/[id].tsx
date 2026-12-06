import { formatChatTime, MAX_MESSAGE_LENGTH, type MessageDto } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useConversation,
  useMarkConversationRead,
  useMessages,
  useSendMessage,
} from '@/features/messaging/useMessaging';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar, Banner, ErrorState, Icon, ScreenHeader, Skeleton, Text } from '@/ui';

export default function ConversationScreen() {
  const t = useTheme();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const conv = useConversation(id);
  const msgs = useMessages(id);
  const send = useSendMessage(id);
  const markRead = useMarkConversationRead(id);
  const [draft, setDraft] = useState('');
  const list = useRef<FlatList<MessageDto>>(null);

  // Mark as read whenever a new incoming message shows up while the screen is open.
  const lastIncoming = [...msgs.messages].reverse().find((m) => !m.mine && !m.readAt)?.id;
  const { mutate: mark } = markRead;
  useEffect(() => {
    if (lastIncoming) mark();
  }, [lastIncoming, mark]);

  const c = conv.data;
  const subjectHref = c?.subject.bookingId
    ? ({ pathname: '/booking/[id]', params: { id: c.subject.bookingId } } as const)
    : c?.subject.requestId
      ? c.viewerRole === 'CLIENT'
        ? ({ pathname: '/request/[id]', params: { id: c.subject.requestId } } as const)
        : ({ pathname: '/opportunity/[id]', params: { id: c.subject.requestId } } as const)
      : null;

  const onSend = () => {
    const body = draft.trim();
    if (!body || send.isPending) return;
    send.mutate(body, { onSuccess: () => setDraft('') });
  };
  const sendError =
    send.error instanceof ApiError
      ? send.error.message
      : send.error
        ? 'Não foi possível enviar.'
        : null;

  if (conv.isError || msgs.isError) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader title="Conversa" />
        <ErrorState
          onRetry={() => {
            void conv.refetch();
            void msgs.refetch();
          }}
        />
      </SafeAreaView>
    );
  }

  // Inverted list: newest at the bottom, scrolls naturally when the keyboard opens.
  const data = [...msgs.messages].reverse();

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={{
            paddingHorizontal: t.size.screenGutter,
            borderBottomWidth: 1,
            borderBottomColor: t.colors.border,
          }}
        >
          <ScreenHeader
            title={c?.counterpart.name ?? ' '}
            right={
              c ? (
                <Avatar
                  name={c.counterpart.name}
                  uri={c.counterpart.avatarUrl}
                  verified={c.counterpart.verified}
                  size="sm"
                />
              ) : undefined
            }
          />
          {c ? (
            <Pressable
              accessibilityRole={subjectHref ? 'link' : undefined}
              disabled={!subjectHref}
              onPress={() => subjectHref && router.push(subjectHref)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.space[2],
                paddingBottom: t.space[3],
                minHeight: 32,
              }}
            >
              <Icon name={c.subject.categoryIcon} size={16} color={t.colors.primary} />
              <Text variant="bodySm" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
                {c.subject.title}
              </Text>
              {subjectHref ? (
                <Icon name="CaretRight" size={14} color={t.colors.textSecondary} />
              ) : null}
            </Pressable>
          ) : (
            <Skeleton height={16} width="60%" />
          )}
        </View>

        {msgs.isPending ? (
          <View style={{ flex: 1, padding: t.size.screenGutter, gap: t.space[3] }}>
            <Skeleton height={44} width="70%" radius={t.radius.lg} />
            <View style={{ alignItems: 'flex-end' }}>
              <Skeleton height={44} width="60%" radius={t.radius.lg} />
            </View>
          </View>
        ) : (
          <FlatList
            ref={list}
            inverted
            data={data}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{
              paddingHorizontal: t.size.screenGutter,
              paddingVertical: t.space[4],
              gap: t.space[2],
            }}
            onEndReached={() => {
              if (msgs.hasNextPage && !msgs.isFetchingNextPage) void msgs.fetchNextPage();
            }}
            onEndReachedThreshold={0.3}
            ListFooterComponent={
              msgs.isFetchingNextPage ? <ActivityIndicator color={t.colors.primary} /> : undefined
            }
            ListEmptyComponent={
              <View
                style={{
                  transform: [{ scaleY: -1 }],
                  paddingVertical: t.space[8],
                  gap: t.space[2],
                }}
              >
                <Text variant="bodyStrong" style={{ textAlign: 'center' }}>
                  Comece a conversa
                </Text>
                <Text variant="bodySm" tone="secondary" style={{ textAlign: 'center' }}>
                  Tire dúvidas sobre o serviço antes de fechar.
                </Text>
              </View>
            }
            renderItem={({ item }) => <Bubble m={item} />}
          />
        )}

        <View
          style={{
            paddingHorizontal: t.size.screenGutter,
            paddingTop: t.space[2],
            paddingBottom: t.space[3],
            gap: t.space[2],
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
            backgroundColor: t.colors.surface,
          }}
        >
          {c && !c.contactsUnlocked ? (
            <Text variant="caption" tone="secondary">
              Telefones e links ficam ocultos até o pagamento. Combine tudo por aqui e pague pelo
              app — é o que garante seu dinheiro.
            </Text>
          ) : null}
          {sendError ? <Banner tone="danger" icon="Warning" message={sendError} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.space[2] }}>
            <TextInput
              accessibilityLabel="Mensagem"
              placeholder="Escreva uma mensagem"
              placeholderTextColor={t.colors.textSecondary}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={MAX_MESSAGE_LENGTH}
              style={{
                flex: 1,
                minHeight: 48,
                maxHeight: 120,
                paddingHorizontal: t.space[4],
                paddingVertical: t.space[3],
                borderRadius: t.radius.lg,
                borderWidth: 1,
                borderColor: t.colors.border,
                backgroundColor: t.colors.bg,
                color: t.colors.text,
                ...t.text.body,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar"
              accessibilityState={{ disabled: !draft.trim() || send.isPending }}
              disabled={!draft.trim() || send.isPending}
              onPress={onSend}
              style={({ pressed }) => ({
                width: 48,
                height: 48,
                borderRadius: 24,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  !draft.trim() || send.isPending
                    ? t.colors.surfaceMuted
                    : pressed
                      ? t.colors.primaryPressed
                      : t.colors.primary,
              })}
            >
              {send.isPending ? (
                <ActivityIndicator color={t.colors.onPrimary} />
              ) : (
                <Icon
                  name="PaperPlaneRight"
                  weight="fill"
                  color={draft.trim() ? t.colors.onPrimary : t.colors.textSecondary}
                />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ m }: { m: MessageDto }) {
  const t = useTheme();
  if (m.kind === 'SYSTEM') {
    return (
      <View
        accessibilityLabel={`Aviso do Ajeita: ${m.body}`}
        style={{
          alignSelf: 'center',
          maxWidth: '90%',
          paddingHorizontal: t.space[3],
          paddingVertical: t.space[2],
          borderRadius: t.radius.md,
          backgroundColor: t.colors.surfaceMuted,
          marginVertical: t.space[2],
        }}
      >
        <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
          {m.body}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
      <View
        style={{
          maxWidth: '80%',
          paddingHorizontal: t.space[3],
          paddingVertical: t.space[2],
          borderRadius: t.radius.lg,
          borderBottomRightRadius: m.mine ? t.radius.xs : t.radius.lg,
          borderBottomLeftRadius: m.mine ? t.radius.lg : t.radius.xs,
          backgroundColor: m.mine ? t.colors.primary : t.colors.surface,
          borderWidth: m.mine ? 0 : 1,
          borderColor: t.colors.border,
          gap: 2,
        }}
      >
        <Text style={{ color: m.mine ? t.colors.onPrimary : t.colors.text }}>{m.body}</Text>
        <Text
          variant="caption"
          style={{
            alignSelf: 'flex-end',
            color: m.mine ? t.colors.onPrimary : t.colors.textSecondary,
            opacity: m.mine ? 0.8 : 1,
          }}
        >
          {m.masked ? 'contato oculto · ' : ''}
          {formatChatTime(m.createdAt)}
        </Text>
      </View>
    </View>
  );
}
