import React from 'react';
import { MessageSquare, Paperclip } from 'lucide-react';
import Avatar from '../common/Avatar';
import { formatUrgencyDot } from '../../utils/formatters';
import { dueOf } from './taskGroups';

// A task on the board.
export const TaskCard = ({ task, onClick, assignee, selected }) => {
  const commentCount = task.commentCount ?? task.comments?.length ?? 0;
  const fileCount = task.attachmentCount ?? task.attachments?.length ?? 0;
  const due = dueOf(task);
  return (
    <button type="button" onClick={() => onClick(task)} aria-current={selected || undefined}
      className={`w-full text-left rounded-lg border p-3 transition-colors ${selected ? 'border-purple bg-purple-soft' : 'border-line bg-white hover:border-purple'}`}>
      <span className="block text-body font-semibold text-ink line-clamp-2 break-words">{task.title}</span>
      {task.clientName && <span className="block text-small text-mute truncate">{task.clientName}</span>}
      <span className="mt-3 flex items-center gap-2 text-small text-mute">
        <span className={due.late ? 'font-semibold text-bad' : ''}>{due.late ? `Late, ${due.text}` : due.text}</span>
        {formatUrgencyDot(task.urgency)}
        <span className="ml-auto flex items-center gap-2">
          {commentCount > 0 && <span className="num inline-flex items-center gap-0.5" title={`${commentCount} comments`}><MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />{commentCount}</span>}
          {fileCount > 0 && <span className="num inline-flex items-center gap-0.5" title={`${fileCount} files`}><Paperclip className="w-3.5 h-3.5" aria-hidden="true" />{fileCount}</span>}
          {assignee && <span title={assignee.name}><Avatar name={assignee.name} src={assignee.avatarUrl} size={24} /><span className="sr-only">{assignee.name}</span></span>}
        </span>
      </span>
    </button>
  );
};

export default TaskCard;
