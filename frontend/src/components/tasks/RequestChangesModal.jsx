import React, { useState } from 'react';
import { AlertCircle, X, Send } from 'lucide-react';

export const RequestChangesModal = ({ isOpen, onClose, onSubmit, taskTitle, isLoading }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Please provide feedback on what needs to be changed.');
      return;
    }
    setError('');
    onSubmit(reason.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-md max-w-md w-full p-4 border border-[#E5E7EB] shadow-lg relative">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#E5E7EB] mb-3">
          <div className="flex items-center gap-1.5 text-red-600">
            <AlertCircle className="w-4 h-4" />
            <h3 className="text-sm font-bold text-[#111111]">Request Changes</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#6B7280] hover:text-[#111111] hover:bg-gray-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#6B7280] mb-3">
          Task: <span className="font-semibold text-[#111111]">{taskTitle}</span>
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#111111] mb-1">
              What needs to be changed? <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Please shorten the intro to 3 seconds and adjust the text positioning on the final frame."
              className="w-full text-xs p-2.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark transition resize-none text-[#111111]"
              autoFocus
            />
            {error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#6B7280] hover:bg-gray-100 rounded transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded transition disabled:opacity-50"
            >
              {isLoading ? 'Submitting...' : 'Request Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RequestChangesModal;
