'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import { messages } from '@/lib/messages';

const INSTALL_DISMISSED_KEY = 'settleit_install_dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

function subscribeNoop(): () => void {
  return () => {};
}

function getStandaloneSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as NavigatorWithStandalone).standalone);
  return displayStandalone || iosStandalone;
}

function getIosSafariSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/.test(ua);
  return isIos && isSafari;
}

const dismissedListeners = new Set<() => void>();
// Set when the dismissal could not be stored, so it still holds for this visit.
let dismissedInMemory = false;

function subscribeDismissed(listener: () => void): () => void {
  dismissedListeners.add(listener);
  return () => {
    dismissedListeners.delete(listener);
  };
}

function getDismissedSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  if (dismissedInMemory) return true;
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function markDismissed(): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, 'true');
    } catch {
      dismissedInMemory = true;
    }
  }
  dismissedListeners.forEach(l => l());
}

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  const isStandalone = useSyncExternalStore(
    subscribeNoop,
    getStandaloneSnapshot,
    () => true
  );
  const isIosSafari = useSyncExternalStore(
    subscribeNoop,
    getIosSafariSnapshot,
    () => false
  );
  const isDismissed = useSyncExternalStore(
    subscribeDismissed,
    getDismissedSnapshot,
    () => true
  );

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (isStandalone || installed || isDismissed) return null;

  const showIosHint = !deferredPrompt && isIosSafari;
  if (!deferredPrompt && !showIosHint) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    setDeferredPrompt(null);
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'dismissed') {
        markDismissed();
      }
    } catch {
      // Prompt unavailable or already consumed - ignore
    }
  };

  return (
    <aside className="install-banner" aria-label={messages.pwa.installBannerAria}>
      <p className="text-sm font-medium">
        {showIosHint ? messages.pwa.installIosMessage : messages.pwa.installMessage}
      </p>
      <div className="flex items-center gap-2 flex-shrink-0">
        {deferredPrompt && (
          <button type="button" onClick={handleInstall} className="btn btn-sm btn-primary">
            {messages.pwa.installButton}
          </button>
        )}
        <button
          type="button"
          onClick={markDismissed}
          className="btn btn-sm btn-ghost install-dismiss-btn"
          aria-label={messages.pwa.dismissInstallAria}
        >
          ✕
        </button>
      </div>
    </aside>
  );
}
