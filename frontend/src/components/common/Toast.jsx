import React from 'react';
import { useNotifications } from '../../context/NotificationContext';
import { CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';

export const Toast = () => {
  const { toastMessage } = useNotifications();

  if (!toastMessage) return null;

  const { message, type } = toastMessage;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />;
      default:
        return <Info className="w-4 h-4 text-brand-dark flex-shrink-0" />;
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 animate-fade-in max-w-sm">
      <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-white border border-[#E5E7EB] rounded-md shadow-md text-[#111111] text-xs font-medium">
        {getIcon()}
        <span className="flex-1">{message}</span>
      </div>
    </div>
  );
};

export default Toast;
