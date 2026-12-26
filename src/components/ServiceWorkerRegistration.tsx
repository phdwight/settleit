'use client';

import { useEffect, useRef, useState } from 'react';
import { messages } from '@/lib/messages';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function ServiceWorkerRegistration() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const refreshingRef = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let active = true;
    let registration: ServiceWorkerRegistration | null = null;
    let hasController = Boolean(navigator.serviceWorker.controller);

    const handleControllerChange = () => {
      if (!hasController) {
        hasController = true;
        return;
      }
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      window.location.reload();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        registration?.update().catch(() => {});
      }
    };

    const trackInstalling = (worker: ServiceWorker) => {
      worker.addEventListener('statechange', () => {
        if (
          active &&
          worker.state === 'installed' &&
          navigator.serviceWorker.controller
        ) {
          setWaitingWorker(worker);
          setDismissed(false);
        }
      });
    };

    const handleUpdateFound = () => {
      const installing = registration?.installing;
      if (installing) trackInstalling(installing);
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    navigator.serviceWorker
      .register(`${basePath}/sw.js`, { scope: `${basePath}/` })
      .then(reg => {
        if (!active) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting);
        }
        if (reg.installing) {
          trackInstalling(reg.installing);
        }
        reg.addEventListener('updatefound', handleUpdateFound);
      })
      .catch(() => {
        // SW registration failed - app still works, just no offline support
      });

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      registration?.removeEventListener('updatefound', handleUpdateFound);
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  const handleUpdate = () => {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <div className="update-banner" role="status" aria-live="polite">
      <p className="text-xs font-medium">{messages.pwa.updateAvailable}</p>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button type="button" onClick={handleUpdate} className="btn btn-sm btn-primary">
          {messages.pwa.updateButton}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="btn btn-sm btn-ghost"
          aria-label={messages.pwa.dismissUpdateAria}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
