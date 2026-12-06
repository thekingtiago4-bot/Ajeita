import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';
import { ConversationList } from './ConversationList';
import { NotificationBell } from './NotificationBell';

export function InboxScreen({
  role,
  emptyBody,
}: {
  role: 'CLIENT' | 'PROFESSIONAL';
  emptyBody: string;
}) {
  const t = useTheme();
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      edges={['top', 'left', 'right']}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: t.space[4],
          paddingBottom: t.space[2],
        }}
      >
        <Text variant="title1">Mensagens</Text>
        <NotificationBell />
      </View>
      <ConversationList role={role} emptyBody={emptyBody} />
    </SafeAreaView>
  );
}
