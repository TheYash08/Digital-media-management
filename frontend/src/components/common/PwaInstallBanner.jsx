import React, { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';

export const PwaInstallBanner = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Never show if already running in standalone PWA window
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      return;
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsVisible(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsVisible(false);
    }
  };

  if (!isVisible) return null;

  return (
    <div className="bg-gradient-to-r from-[#4C1D95] to-[#6D28D9] text-white px-4 py-2.5 flex items-center justify-between shadow-sm text-xs md:text-sm">
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 bg-brand-light/20 rounded-lg flex items-center justify-center text-brand-light">
          <Download className="w-4 h-4" />
        </div>
        <div>
          <span className="font-semibold text-white">Install Obsidian Media PWA</span>
          <span className="hidden sm:inline text-slate-300 ml-1.5">— Install on desktop or phone for quick access.</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={handleInstallClick}
          className="px-3 py-1 bg-brand-light hover:bg-white text-brand-dark font-semibold rounded-lg text-xs transition"
        >
          Install App
        </button>
        <button
          onClick={() => setIsVisible(false)}
          className="p-1 text-slate-400 hover:text-white"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default PwaInstallBanner;
