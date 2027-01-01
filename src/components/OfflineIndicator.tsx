import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC<{ language?: 'mr' | 'en' }> = ({ language = 'mr' }) => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-12 left-3 z-[90] flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-lg border border-amber-300">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {language === 'mr'
          ? 'ऑफलाइन मोड — डेटा सुरक्षित सेव्ह होत आहे'
          : 'Offline mode — saving safely locally'}
      </span>
    </div>
  );
};
