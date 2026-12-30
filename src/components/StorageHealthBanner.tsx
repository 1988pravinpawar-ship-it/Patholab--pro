import React, { useEffect, useState } from 'react';
import { AlertTriangle, HardDrive, X } from 'lucide-react';
import type { StorageHealthAlert } from '../utils/storageKeys';

interface StorageHealthBannerProps {
  language: 'mr' | 'en';
}

export const StorageHealthBanner: React.FC<StorageHealthBannerProps> = ({ language }) => {
  const [alert, setAlert] = useState<StorageHealthAlert | null>(null);
  const isMr = language === 'mr';

  useEffect(() => {
    const onBrowserAlert = (event: Event) => {
      const detail = (event as CustomEvent<StorageHealthAlert>).detail;
      if (detail && (detail.messageMr || detail.messageEn)) {
        setAlert(detail);
      }
    };
    window.addEventListener('patholab:storage-alert', onBrowserAlert);

    const desktop = (
      window as unknown as {
        patholabDesktop?: {
          onStorageAlert?: (cb: (payload: StorageHealthAlert) => void) => () => void;
        };
      }
    ).patholabDesktop;

    let unsubDesktop: (() => void) | undefined;
    if (desktop?.onStorageAlert) {
      unsubDesktop = desktop.onStorageAlert((payload) => {
        if (payload && (payload.messageMr || payload.messageEn)) {
          setAlert(payload);
        }
      });
    }

    return () => {
      window.removeEventListener('patholab:storage-alert', onBrowserAlert);
      if (unsubDesktop) unsubDesktop();
    };
  }, []);

  if (!alert) return null;

  const isFallback = alert.severity === 'warning' || Boolean(alert.fallbackDrive);
  const message = isMr ? alert.messageMr || alert.messageEn : alert.messageEn || alert.messageMr;

  return (
    <div
      role="alert"
      className={`fixed bottom-12 right-4 left-4 sm:left-auto sm:max-w-lg z-[95] rounded-2xl border-2 shadow-2xl p-4 flex items-start gap-3 ${
        isFallback
          ? 'bg-[#FFFBEB] border-[#D97706] text-[#78350F]'
          : 'bg-[#FEF2F2] border-[#DC2626] text-[#7F1D1D]'
      }`}
    >
      <div
        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
          isFallback ? 'bg-[#FDE68A] text-[#92400E]' : 'bg-[#FEE2E2] text-[#B91C1C]'
        }`}
      >
        {isFallback ? <HardDrive className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-extrabold text-sm leading-snug">
          {isFallback
            ? isMr
              ? 'दुसऱ्या ड्राईव्हवर डेटा सुरक्षित सेव्ह झाला'
              : 'Data Saved to Alternate Drive'
            : isMr
            ? 'डेटा सेव्ह चेतावणी!'
            : 'Data Save Warning!'}
        </p>
        <p className="text-xs font-semibold mt-1 leading-relaxed break-words">{message}</p>
        {alert.fallbackPath && (
          <p className="text-[11px] font-mono mt-1 opacity-80 break-all">{alert.fallbackPath}</p>
        )}
      </div>
      <button
        type="button"
        aria-label={isMr ? 'सूचना बंद करा' : 'Dismiss warning'}
        onClick={() => setAlert(null)}
        className="p-1 rounded-lg hover:bg-black/10 transition cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
