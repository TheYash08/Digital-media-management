import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Link2, RefreshCw, Download, Unplug, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import PageHeader from '../../components/common/PageHeader';
import api from '../../services/api';

// Owner only. Connect Zoho Books so invoices (with GST) are made there:
// Velnox creates a customer for each client, sends subscriptions as recurring
// invoices and reads invoice status back onto client pages.

const OUTCOMES = {
  connected: ['success', 'Zoho Books is connected.'],
  choose: ['success', 'Connected. Pick which Zoho Books organisation to use.'],
  expired: ['error', 'That connection attempt expired. Press Connect again.'],
  cancelled: ['warning', 'Connecting was cancelled in Zoho.'],
  failed: ['error', "Zoho Books didn't accept the connection. Check the keys on the server and try again."]
};

export const IntegrationsPage = () => {
  const { showToast } = useNotifications();
  const [params, setParams] = useSearchParams();
  const [zoho, setZoho] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setZoho((await api.get('/integrations/zoho')).zoho);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load integrations.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Coming back from Zoho: say how it went, once.
  useEffect(() => {
    const o = OUTCOMES[params.get('zoho')];
    if (o) {
      showToast(o[1], o[0]);
      setParams({}, { replace: true });
    }
  }, [params, setParams, showToast]);

  const run = async (name, fn) => {
    setBusy(name);
    try {
      const res = await fn();
      if (res?.message) showToast(res.message, 'success');
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const connect = async () => {
    setBusy('connect');
    try {
      const { url } = await api.post('/integrations/zoho/connect', {});
      window.location.assign(url);
    } catch (err) {
      showToast(err.message, 'error');
      setBusy('');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader eyebrow="Settings" title="Integrations" note="Connect the tools you already use. Only you can see this page." />
      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}
      {!zoho && !error && <div className="eyebrow p-6 text-center">Loading</div>}

      {zoho && (
        <section className="panel p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-ink">Zoho Books</h2>
              <p className="text-[12.5px] text-mute max-w-lg">
                Make GST invoices in Zoho Books. Velnox creates a Zoho customer for each client, sends subscriptions over
                as recurring invoices, and shows each invoice's status on the client's page.
              </p>
            </div>
            {zoho.connected
              ? <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700"><CheckCircle2 className="w-4 h-4" /> Connected</span>
              : <span className="text-[12px] text-mute">Not connected</span>}
          </div>

          {!zoho.configured && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[12.5px]">
              {zoho.connected
                ? "The Zoho keys are missing from this server's settings, so syncing won't work until they're added back."
                : <>Zoho Books isn't set up on this server yet. It needs a Zoho app's Client ID and Secret, the redirect address and
                  an encryption key in the server's settings (see <code>backend/.env.example</code>).</>}
            </div>
          )}

          {zoho.connected ? (
            <>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
                <div><dt className="eyebrow">Organisation</dt><dd className="text-ink">{zoho.organizationName || 'Not picked yet'}</dd></div>
                <div><dt className="eyebrow">Connected</dt><dd className="text-ink">{zoho.connectedAt ? format(new Date(zoho.connectedAt), 'd MMM yyyy') : '—'}</dd></div>
                <div><dt className="eyebrow">Last sync</dt><dd className="text-ink">{zoho.lastSyncAt ? format(new Date(zoho.lastSyncAt), 'd MMM, h:mm a') : 'Not yet'}</dd></div>
              </dl>
              {zoho.lastError && <p className="text-[12px] text-signal-700">Last problem: {zoho.lastError}</p>}

              {!zoho.organizationId && zoho.organizations.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[12.5px] text-ink">Your Zoho account has more than one organisation. Which one should Velnox use?</p>
                  <div className="flex flex-wrap gap-2">
                    {zoho.organizations.map((o) => (
                      <button key={o.id} disabled={!!busy} onClick={() => run('org', () => api.put('/integrations/zoho/organization', { organizationId: o.id }))} className="btn-line">{o.name}</button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button disabled={!!busy || !zoho.organizationId} onClick={() => run('sync', () => api.post('/integrations/zoho/sync-clients', {}))} className="btn-ink">
                  <RefreshCw className={`w-3.5 h-3.5 ${busy === 'sync' ? 'animate-spin' : ''}`} /> Sync clients to Zoho
                </button>
                <button disabled={!!busy || !zoho.organizationId} onClick={() => run('pull', () => api.post('/integrations/zoho/pull', {}))} className="btn-line">
                  <Download className="w-3.5 h-3.5" /> Get invoice status
                </button>
                <button disabled={!!busy} onClick={() => window.confirm('Disconnect Zoho Books? Invoices already read stay on client pages.') && run('disconnect', () => api.delete('/integrations/zoho'))} className="btn-line !text-signal-700">
                  <Unplug className="w-3.5 h-3.5" /> Disconnect
                </button>
              </div>
              <p className="text-[11.5px] text-mute">To send a subscription as a recurring invoice, open the client and press “Send to Zoho” next to it.</p>
            </>
          ) : (
            <button disabled={!zoho.configured || busy === 'connect'} onClick={connect} className="btn-ink">
              <Link2 className="w-3.5 h-3.5" /> {busy === 'connect' ? 'Opening Zoho…' : 'Connect Zoho Books'}
            </button>
          )}
        </section>
      )}
    </div>
  );
};

export default IntegrationsPage;
