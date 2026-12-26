import React, { useEffect, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import api from '../../services/api';

// Stays until the link in the email is clicked, on this device or another.
export const ConfirmEmailBanner = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useNotifications();
  const [busy, setBusy] = useState(false);
  const waiting = !!user?.mustConfirmEmail;

  useEffect(() => {
    if (!waiting) return undefined;
    const back = () => { if (document.visibilityState === 'visible') refreshUser(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!waiting) return null;
  const resend = async () => {
    setBusy(true);
    try { showToast((await api.post('/auth/confirm-email/resend', {})).message, 'success'); } catch (err) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  return (
    <div role="status" className="bg-purple-soft text-ink text-body px-4 py-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
      <span className="flex items-start gap-2 min-w-0"><MailCheck className="w-4 h-4 mt-0.5 shrink-0 text-purple-deep" aria-hidden="true" /><span className="min-w-0 break-words">Confirm your email to upload work and invite people. We sent a link to <b>{user.email}</b>.</span></span>
      <button type="button" onClick={resend} disabled={busy} className="font-semibold text-purple-deep underline underline-offset-4 min-h-8">{busy ? 'Sending…' : 'Send it again'}</button>
    </div>
  );
};

export default ConfirmEmailBanner;
