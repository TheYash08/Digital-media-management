import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ChevronDown, FileSpreadsheet, ListOrdered, FileText, SquarePen } from 'lucide-react';
import { DropMenu } from '../ui/menu';

// One "New task" button. The main part opens the quick form; the arrow offers
// the bulk options (several at once, or straight from a client's script PDF).
export const NewTaskMenu = ({ onSingle, clientId = '', importUrl }) => {
  const navigate = useNavigate();
  const go = (method) => {
    const q = new URLSearchParams();
    if (clientId && clientId !== 'none') q.set('clientId', clientId);
    if (method) q.set('method', method);
    navigate(`/tasks/bulk${q.size ? `?${q}` : ''}`);
  };
  return (
    <div className="inline-flex">
      <button type="button" onClick={onSingle} title="New task (N)" className="btn-ink !rounded-r-none !pr-3"><Plus className="w-4 h-4" /> New task</button>
      <DropMenu
        label="More ways to add tasks"
        width="w-64"
        trigger={<button type="button" aria-label="More ways to add tasks" className="btn-ink !rounded-l-none !px-2.5 border-l border-white/20"><ChevronDown className="w-4 h-4" /></button>}
        items={[
          { icon: SquarePen, label: 'One task', hint: 'Quick form', onClick: onSingle },
          { icon: ListOrdered, label: 'Several at once', hint: 'Numbered titles or a pasted list', onClick: () => go('') },
          { icon: FileText, label: 'From a script PDF', hint: 'One task per script in the file', onClick: () => go('pdf') },
          { icon: FileSpreadsheet, label: 'From a spreadsheet', hint: 'Google Sheets, Notion or a CSV file', onClick: () => navigate(importUrl || `/tasks/import${clientId && clientId !== 'none' ? `?clientId=${clientId}` : ''}`) }
        ]}
      />
    </div>
  );
};

export default NewTaskMenu;
