import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, Text } from '@/ui';
import { useNotifications } from './useMessaging';

/** Header bell with unread count; opens the notification center. */
export function NotificationBell() {
  const t = useTheme();
  const { data } = useNotifications();
  const unread = data?.unreadCount ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notificações, ${unread} não lidas` : 'Notificações'}
      hitSlop={8}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
      })}
    >
      <Icon name="Bell" />
      {unread > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: 6,
            right: 4,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            backgroundColor: t.colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            variant="caption"
            style={{
              color: t.colors.onPrimary,
              fontFamily: t.fontFamily.bodySemibold,
              fontSize: 11,
              lineHeight: 14,
            }}
          >
            {unread > 9 ? '9+' : String(unread)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
