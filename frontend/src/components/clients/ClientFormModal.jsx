import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Dialog } from '../ui/dialog';
import { Field } from '../common/kit';
import clientService from '../../services/clientService';
import { useNotifications } from '../../context/NotificationContext';
import { SOCIAL_PLATFORMS } from './clientUtils';

const EMPTY = {
  name: '', industry: '', status: 'active',
  contactName: '', contactEmail: '', contactPhone: '', website: '',
  socials: {}, notes: '', monthlyTarget: '', freeRevisions: '', revisionFee: ''
};

// Add a client, or edit one when `client` is given.
export const ClientFormModal = ({ client = null, onClose, onSaved }) => {
  const { showToast } = useNotifications();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(client ? { ...EMPTY, ...client, monthlyTarget: client.monthlyTarget ? String(client.monthlyTarget) : '', freeRevisions: client.freeRevisions ?? '', revisionFee: client.revisionFee || '', socials: { ...(client.socials || {}) } } : EMPTY);
  }, [client]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setSocial = (key) => (e) => setForm((f) => ({ ...f, socials: { ...f.socials, [key]: e.target.value } }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Give the client a name.');
      return;
    }
    setIsSaving(true);
    setError('');
    const payload = {
      name: form.name, industry: form.industry, status: form.status,
      contactName: form.contactName, contactEmail: form.contactEmail, contactPhone: form.contactPhone,
      website: form.website, notes: form.notes,
      monthlyTarget: form.monthlyTarget === '' ? 0 : Number(form.monthlyTarget),
      freeRevisions: form.freeRevisions === '' ? null : Number(form.freeRevisions),
      revisionFee: form.revisionFee,
      socials: Object.fromEntries(Object.entries(form.socials).map(([k, v]) => [k, (v || '').trim()]).filter(([, v]) => v))
    };
    try {
      const res = client
        ? await clientService.updateClient(client.id, payload)
        : await clientService.createClient(payload);
      showToast(res.message || 'Client saved', 'success');
      onSaved?.(res.client);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save the client.');
    } finally {
      setIsSaving(false);
    }
  };

  const footer = (
    <>
      <button type="button" onClick={onClose} className="btn-line">Cancel</button>
      <button type="submit" form="client-form" disabled={isSaving} className="btn-ink">{isSaving ? 'Saving…' : client ? 'Save' : 'Add client'}</button>
    </>
  );
  return (
    <Dialog title={client ? `Edit ${client.name}` : 'Add a client'} onClose={onClose} width="max-w-xl" footer={footer}>
      <form id="client-form" onSubmit={handleSubmit} className="space-y-5 pb-1">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field id="cf-name" label="Name" className="sm:col-span-2"><input id="cf-name" data-autofocus value={form.name} onChange={set('name')} placeholder="Kesar Cold Brew" className="field" /></Field>
          <Field id="cf-industry" label="What they do" optional><input id="cf-industry" value={form.industry} onChange={set('industry')} placeholder="Coffee brand" className="field" /></Field>
          <Field id="cf-status" label="Status">
            <select id="cf-status" value={form.status} onChange={set('status')} className="field"><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select>
          </Field>
          <Field id="client-monthly" label="Pieces a month" optional hint="How many reels or posts you owe them. Leave empty if there’s no set number." className="sm:col-span-2">
            <input id="client-monthly" type="number" min={0} max={500} step={1} inputMode="numeric" value={form.monthlyTarget} onChange={set('monthlyTarget')} placeholder="12" className="field sm:!w-32" />
          </Field>
        </div>
        <Section title="Revisions" note="Each “Request changes” from the client counts as one. They’re told before their last free one, and before a paid one." open={!!(client?.revisionFee || client?.freeRevisions != null)}>
          <Field id="cf-free" label="Free for each video" optional><input id="cf-free" type="number" min={0} max={50} step={1} inputMode="numeric" value={form.freeRevisions} onChange={set('freeRevisions')} placeholder="2" className="field" /></Field>
          <Field id="cf-fee" label="Each extra one costs" optional><input id="cf-fee" value={form.revisionFee} onChange={set('revisionFee')} maxLength={60} placeholder="₹1,500" className="field" /></Field>
        </Section>
        <Section title="Contact" open={!!(client?.contactName || client?.contactEmail || client?.contactPhone || client?.website)}>
          <Field id="cf-cname" label="Name"><input id="cf-cname" value={form.contactName} onChange={set('contactName')} className="field" /></Field>
          <Field id="cf-cemail" label="Email"><input id="cf-cemail" type="email" value={form.contactEmail} onChange={set('contactEmail')} className="field" /></Field>
          <Field id="cf-cphone" label="Phone"><input id="cf-cphone" type="tel" value={form.contactPhone} onChange={set('contactPhone')} className="field" /></Field>
          <Field id="cf-web" label="Website"><input id="cf-web" value={form.website} onChange={set('website')} placeholder="kesarcoldbrew.in" className="field" /></Field>
        </Section>
        <Section title="Social accounts" open={SOCIAL_PLATFORMS.some((p) => client?.socials?.[p.key])}>
          {SOCIAL_PLATFORMS.map(({ key, label, icon: Icon }) => (
            <label key={key} className="relative block">
              <span className="sr-only">{label}</span>
              <Icon className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input value={form.socials[key] || ''} onChange={setSocial(key)} placeholder={`${label} link or @name`} className="field !pl-9" />
            </label>
          ))}
        </Section>
        <Field id="cf-notes" label="Notes" optional><textarea id="cf-notes" value={form.notes} onChange={set('notes')} rows={3} placeholder="Brand rules, posting days, who signs off" className="field" /></Field>
      </form>
    </Dialog>
  );
};

// Extra details stay folded until they're needed or already filled in.
const Section = ({ title, note, open, children }) => (
  <details open={open} className="group border-t border-line pt-4">
    <summary className="flex items-center gap-2 cursor-pointer list-none text-body font-semibold [&::-webkit-details-marker]:hidden pointer-coarse:min-h-9"><ChevronDown className="w-4 h-4 text-mute -rotate-90 group-open:rotate-0 transition-transform" aria-hidden="true" />{title}</summary>
    {note && <p className="mt-1.5 text-small text-mute">{note}</p>}
    <div className="mt-3 grid sm:grid-cols-2 gap-4">{children}</div>
  </details>
);

export default ClientFormModal;
