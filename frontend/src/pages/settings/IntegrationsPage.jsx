import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Link2, RefreshCw, Download, Unplug, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { Card, Problem, Tag, Waiting } from '../../components/common/kit';
import { DropMenu } from '../../components/ui/menu';
import { confirmDialog } from '../../components/ui/dialog';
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
      setError(err.message || 'Integrations did not load.');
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

  const disconnect = async () => {
    if (await confirmDialog({ title: 'Disconnect Zoho Books?', body: 'Velnox stops sending clients and bills to Zoho. Invoices already read stay on client pages.', action: 'Disconnect', danger: true })) run('disconnect', () => api.delete('/integrations/zoho'));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <header className="pb-2"><h1 className="page-title">Integrations</h1><p className="text-read text-mute">Connect the tools you already use. Only you can see this page.</p></header>
      {error && <Problem message={error} onRetry={load} />}
      {!zoho && !error && <Waiting rows={1} />}
      {zoho && (
        <Card>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-section font-semibold">Zoho Books</h2>
            {zoho.connected ? <Tag tone="ok" icon={CheckCircle2}>Connected</Tag> : <Tag>Not connected</Tag>}
          </div>
          <p className="mt-1.5 text-body text-mute max-w-[58ch]">Make GST invoices in Zoho. Velnox adds each client there, sends their subscription as a repeating invoice, and shows on the client’s page whether it’s paid.</p>

          {!zoho.configured && (
            <p className="mt-5 flex gap-3 rounded-xl bg-warn-soft px-4 py-3 text-body">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-warn" aria-hidden="true" />
              <span>{zoho.connected ? 'The Zoho keys are missing from the server, so nothing syncs until they’re added back.'
                : <>This server isn’t set up for Zoho yet. Add a Zoho app’s Client ID and Secret, the redirect address and an encryption key to the server’s settings. The names are in <code className="font-sans font-semibold">backend/.env.example</code>.</>}</span>
            </p>
          )}

          {zoho.connected ? (
            <>
              <dl className="mt-5 divide-y divide-line border-y border-line text-body">
                {[['Organisation', zoho.organizationName || 'Not picked yet'], ['Connected', zoho.connectedAt ? format(new Date(zoho.connectedAt), 'd MMM yyyy') : 'Unknown'], ['Last sync', zoho.lastSyncAt ? format(new Date(zoho.lastSyncAt), 'd MMM, h:mm a') : 'Not yet']].map(([k, v]) => (
                  <div key={k} className="py-3 flex gap-4"><dt className="w-28 shrink-0 text-mute">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>
                ))}
              </dl>
              {zoho.lastError && <p className="mt-3 text-body text-bad">Last problem: {zoho.lastError}</p>}
              {!zoho.organizationId && zoho.organizations.length > 0 && (
                <div className="mt-5"><p className="text-body font-semibold">Which organisation should Velnox use?</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">{zoho.organizations.map((o) => <button key={o.id} type="button" disabled={!!busy} onClick={() => run('org', () => api.put('/integrations/zoho/organization', { organizationId: o.id }))} className="btn-line">{o.name}</button>)}</div>
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button type="button" disabled={!!busy || !zoho.organizationId} onClick={() => run('sync', () => api.post('/integrations/zoho/sync-clients', {}))} className="btn-ink"><RefreshCw className={`w-4 h-4 ${busy === 'sync' ? 'animate-spin' : ''}`} /> Send clients to Zoho</button>
                <button type="button" disabled={!!busy || !zoho.organizationId} onClick={() => run('pull', () => api.post('/integrations/zoho/pull', {}))} className="btn-line"><Download className="w-4 h-4" /> Check invoices</button>
                <DropMenu label="More for Zoho Books" items={[{ label: 'Disconnect', icon: Unplug, danger: true, disabled: !!busy, onClick: disconnect }]} width="w-44" />
              </div>
              <p className="mt-4 text-small text-mute">To send one subscription as a repeating invoice, open the client’s Billing tab.</p>
            </>
          ) : (
            <button type="button" disabled={!zoho.configured || busy === 'connect'} onClick={connect} className="btn-ink mt-5"><Link2 className="w-4 h-4" /> {busy === 'connect' ? 'Opening Zoho…' : 'Connect Zoho Books'}</button>
          )}
        </Card>
      )}
    </div>
  );
};

export default IntegrationsPage;
