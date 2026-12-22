import React from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';

const ICONS = {
  success: [CheckCircle2, 'text-purple-bright'],
  error: [AlertCircle, 'text-[#FF9AA2]'],
  warning: [AlertTriangle, 'text-[#F3C777]']
};

export const Toast = () => {
  const { toastMessage, hideToast } = useNotifications();
  const [Icon, tint] = ICONS[toastMessage?.type] || [Info, 'text-purple-bright'];
  return (
    <div className="fixed z-[80] inset-x-4 bottom-24 lg:bottom-6 flex justify-center pointer-events-none" role="status" aria-live="polite">
      {toastMessage && (
        <div key={toastMessage.id} className="dark flex items-center gap-2.5 px-4 min-h-11 py-2.5 rounded-full bg-ink text-white text-body shadow-modal ring-1 ring-white/10 animate-slide-up max-w-md">
          <Icon className={`w-[18px] h-[18px] shrink-0 ${tint}`} aria-hidden="true" />
          <span>{toastMessage.message}</span>
          {toastMessage.action && (
            <button type="button" onClick={() => { hideToast(); toastMessage.action.onClick(); }} className="pointer-events-auto -mr-2 px-2.5 h-8 rounded-full font-semibold text-purple-bright hover:text-white hover:bg-white/10">{toastMessage.action.label}</button>
          )}
        </div>
      )}
    </div>
  );
};

export default Toast;
