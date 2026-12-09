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
      <div className="bg-emerald-600 text-white text-xs font-medium py-1.5 px-4 text-center flex items-center justify-center gap-2 transition-all">
        <Wifi className="w-3.5 h-3.5" />
        <span>Back online. All sync restored.</span>
      </div>
    );
  }

  if (!isOffline) return null;

  return (
    <div className="bg-slate-900 text-amber-300 text-xs font-medium py-1.5 px-4 text-center flex items-center justify-center gap-2 border-b border-slate-800">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>You are currently offline. Running from cached PWA shell.</span>
    </div>
  );
};

export default OfflineBanner;
