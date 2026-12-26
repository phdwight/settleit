'use client';

import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { messages } from '@/lib/messages';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <p className="text-xs font-medium">{messages.pwa.offlineMessage}</p>
    </div>
  );
}
