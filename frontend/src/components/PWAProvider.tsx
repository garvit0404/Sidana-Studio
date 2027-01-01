'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { WifiOff, Download, X } from 'lucide-react';
import { businessInfo } from '@/config/business';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const subscribeOnline = (callback: () => void) => {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};

const getOnlineSnapshot = () => navigator.onLine;
const getOnlineServerSnapshot = () => true;

export default function PWAProvider({ children }: { children: React.ReactNode }) {
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Service Worker Registration (public static allowlist only)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const registerSW = () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      };
      if (document.readyState === 'complete') {
        registerSW();
      } else {
        window.addEventListener('load', registerSW, { once: true });
      }
    }

    const handleBeforeInstall = (e: Event) => {
      try {
        if (window.sessionStorage.getItem('pwa_banner_dismissed') === '1') {
          return;
        }
      } catch {}
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
    }
    setInstallPrompt(null);
  };

  const handleDismiss = () => {
    setDismissed(true);
    setInstallPrompt(null);
    try {
      window.sessionStorage.setItem('pwa_banner_dismissed', '1');
    } catch {}
  };

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          className="fixed top-0 left-0 right-0 z-[60] bg-red-700 text-white text-xs font-medium py-2 px-4 text-center flex items-center justify-center gap-2"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You are currently offline. Live gallery sync requires an internet connection.</span>
        </div>
      )}

      {installPrompt && !isInstalled && !dismissed && (
        <div
          role="complementary"
          aria-label="Install app"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-80 z-30 p-3.5 rounded-[10px] bg-[#1A1410]/95 backdrop-blur-md border border-[#C9A56C]/45 shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C9A56C]">
              Install {businessInfo.name}
            </div>
            <div className="text-[11px] text-[#C8B8A4] truncate">
              Quick access to your gallery
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex items-center gap-1 px-3 py-1.5 rounded-[5px] bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-[11px] font-medium uppercase tracking-wider transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Install
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="p-1.5 rounded-[5px] text-[#A99C8B] hover:text-[#F6EAD7] hover:bg-[#2A221B] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {children}
    </>
  );
}
