'use client';

import { useApp } from '@/contexts/AppContext';
import { messages } from '@/lib/messages';

export function SaveErrorBanner() {
  const { saveFailed } = useApp();
  if (!saveFailed) return null;

  return (
    <div className="offline-banner" role="alert">
      <p className="text-xs font-medium">{messages.storage.saveFailed}</p>
    </div>
  );
}
