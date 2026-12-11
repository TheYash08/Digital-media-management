import React, { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import clientService from '../../services/clientService';
import { useNotifications } from '../../context/NotificationContext';
import { SOCIAL_PLATFORMS } from './clientUtils';

const EMPTY = {
  name: '', industry: '', status: 'active',
  contactName: '', contactEmail: '', contactPhone: '', website: '',
  socials: {}, notes: ''
};

const inputClass =
  'w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]';

// Add a client, or edit one when `client` is given.
export const ClientFormModal = ({ client = null, onClose, onSaved }) => {
  const { showToast } = useNotifications();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(client ? { ...EMPTY, ...client, socials: { ...(client.socials || {}) } } : EMPTY);
  }, [client]);

  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setSocial = (key) => (e) => setForm((f) => ({ ...f, socials: { ...f.socials, [key]: e.target.value } }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Client name is required.');
      return;
    }
    setIsSaving(true);
    setError('');
    const payload = {
      name: form.name, industry: form.industry, status: form.status,
      contactName: form.contactName, contactEmail: form.contactEmail, contactPhone: form.contactPhone,
      website: form.website, notes: form.notes,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-md w-full max-w-2xl border border-[#E5E7EB] shadow-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E7EB]">
          <div>
            <h3 className="text-sm font-bold text-[#111111]">{client ? `Edit ${client.name}` : 'Add Client'}</h3>
            <p className="text-[11px] text-[#6B7280] mt-0.5">Brand details, contacts and social platforms</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#111111] mb-1">Client Name <span className="text-red-500">*</span></label>
              <input value={form.name} onChange={set('name')} placeholder="e.g. Avanse" className={inputClass} autoFocus />
            </div>
            <div>
              <label className="block font-medium text-[#111111] mb-1">Status</label>
              <select value={form.status} onChange={set('status')} className={inputClass}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block font-medium text-[#111111] mb-1">Industry / About</label>
              <input value={form.industry} onChange={set('industry')} placeholder="e.g. Education loans" className={inputClass} />
            </div>
          </section>

          <section>
            <h4 className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-2">Point of contact</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input value={form.contactName} onChange={set('contactName')} placeholder="Contact name" aria-label="Contact name" className={inputClass} />
              <input value={form.contactEmail} onChange={set('contactEmail')} placeholder="Contact email" aria-label="Contact email" type="email" className={inputClass} />
              <input value={form.contactPhone} onChange={set('contactPhone')} placeholder="Phone" aria-label="Phone" className={inputClass} />
              <input value={form.website} onChange={set('website')} placeholder="Website, e.g. avanse.com" aria-label="Website" className={inputClass} />
            </div>
          </section>

          <section>
            <h4 className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-2">Social platforms</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SOCIAL_PLATFORMS.map(({ key, label, icon: Icon }) => (
                <label key={key} className="relative block">
                  <Icon className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={form.socials[key] || ''}
                    onChange={setSocial(key)}
                    placeholder={`${label} link or @handle`}
                    aria-label={label}
                    className={`${inputClass} pl-8`}
                  />
                </label>
              ))}
            </div>
          </section>

          <section>
            <label className="block text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-2">Notes</label>
            <textarea
              value={form.notes}
              onChange={set('notes')}
              rows={3}
              placeholder="Brand guidelines, posting schedule, approvals process..."
              className={inputClass}
            />
          </section>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-[#6B7280] bg-[#F7F7F8] hover:bg-gray-200/70 rounded">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white font-medium rounded disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : client ? 'Save Changes' : 'Add Client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ClientFormModal;
