import { InboxScreen } from '@/features/messaging/InboxScreen';

export default function MessagesTab() {
  return (
    <InboxScreen
      role="CLIENT"
      emptyBody="As conversas com profissionais começam quando você recebe uma proposta."
    />
  );
}
