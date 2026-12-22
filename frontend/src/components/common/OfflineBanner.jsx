import React, { useState, useEffect } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export const OfflineBanner = () => {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setShowReconnected(true);
      setTimeout(() => setShowReconnected(false), 3000);
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (showReconnected) {
    return (
      <div role="status" className="bg-[#16704A] text-white text-body font-semibold py-2 px-4 flex items-center justify-center gap-2">
        <Wifi className="w-4 h-4" aria-hidden="true" />
        <span>You’re back online</span>
      </div>
    );
  }

  if (!isOffline) return null;

  return (
    <div role="status" className="bg-warn-soft text-ink text-body font-semibold py-2 px-4 flex items-center justify-center gap-2">
      <WifiOff className="w-4 h-4 text-warn" aria-hidden="true" />
      <span>You’re offline. New changes won’t save until you’re back.</span>
    </div>
  );
};

export default OfflineBanner;
