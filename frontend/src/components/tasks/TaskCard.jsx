import React from 'react';
import { 
  DEPARTMENTS, 
  formatStatusBadge, 
  formatUrgencyDot 
} from '../../utils/formatters';
import { 
  Clock, 
  Paperclip, 
  MessageSquare, 
  ArrowUpRight, Building2 } from 'lucide-react';
import { format, isPast, isToday } from 'date-fns';

export const TaskCard = ({ task, onClick, assignee, manager }) => {
  // Task lists send counts; a full task (after an edit) has the arrays.
  const commentCount = task.commentCount ?? task.comments?.length ?? 0;
  const attachmentCount = task.attachmentCount ?? task.attachments?.length ?? 0;
  const dept = DEPARTMENTS[task.type] || { label: 'General' };
  
  const isOverdue = task.deadline && isPast(new Date(task.deadline)) && !isToday(new Date(task.deadline)) && task.status !== 'finished';
  const isDueToday = task.deadline && isToday(new Date(task.deadline)) && task.status !== 'finished';

  return (
    <div
      onClick={() => onClick(task)}
      className="bg-card rounded-md p-3.5 border border-[#E3DCCD] hover:border-brand-dark/50 transition cursor-pointer flex flex-col justify-between"
    >
      <div>
        {/* Top: Category & Urgency */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-medium text-[#6F6758] bg-[#F7F6F3] px-2 py-0.5 rounded border border-[#E3DCCD]">
            {dept.label}
          </span>
          <div>
            {formatUrgencyDot(task.urgency)}
          </div>
        </div>

        {/* Task Title */}
        <h4 className="text-xs font-semibold text-[#17140F] hover:text-brand-dark transition line-clamp-2 leading-snug mb-1">
          {task.title}
        </h4>

        {/* Short Description */}
        <p className="text-[11px] text-[#6F6758] line-clamp-2 leading-relaxed mb-3">
          {task.description || 'No additional instructions provided.'}
        </p>
        {task.clientName && (
          <span className="inline-flex items-center gap-1 -mt-2 mb-2 px-1.5 py-0.5 rounded bg-[#FCE6DB] text-[#A8300F] text-[10px] font-medium">
            <Building2 className="w-3 h-3" />
            {task.clientName}
          </span>
        )}
      </div>

      {/* Footer Info: Assignee, Deadline & Status */}
      <div className="pt-2.5 border-t border-[#E3DCCD] space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-[#6F6758] truncate">
            {assignee?.avatarUrl ? (
              <img
                src={assignee.avatarUrl}
                alt={assignee.name}
                className="w-4 h-4 rounded-full object-cover"
              />
            ) : (
              <div className="w-4 h-4 rounded-full bg-brand-light/30 text-brand-dark font-bold text-[9px] flex items-center justify-center">
                {assignee?.name?.charAt(0) || 'U'}
              </div>
            )}
            <span className="truncate font-medium text-[#17140F]">
              {assignee?.name || 'Unassigned'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[#6F6758]">
            {attachmentCount > 0 && (
              <span className="flex items-center gap-0.5 text-[10px]" title={`${attachmentCount} attachments`}>
                <Paperclip className="w-3 h-3" />
                <span>{attachmentCount}</span>
              </span>
            )}
            {commentCount > 0 && (
              <span className="flex items-center gap-0.5 text-[10px]" title={`${commentCount} comments`}>
                <MessageSquare className="w-3 h-3" />
                <span>{commentCount}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className={`text-[11px] font-medium ${isOverdue ? 'text-red-600 font-semibold' : isDueToday ? 'text-amber-700 font-semibold' : 'text-[#6F6758]'}`}>
            {task.deadline ? format(new Date(task.deadline), 'dd MMM yyyy') : 'No deadline'}
          </span>

          <div>
            {formatStatusBadge(task.status)}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TaskCard;
