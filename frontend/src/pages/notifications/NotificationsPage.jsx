import React from 'react';
import { useNotifications } from '../../context/NotificationContext';
import { useNavigate } from 'react-router-dom';
import { 
  Bell, 
  CheckCheck, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import EmptyState from '../../components/common/EmptyState';

export const NotificationsPage = () => {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const navigate = useNavigate();

  const handleNotificationClick = (notif) => {
    markAsRead(notif.id);
    if (notif.taskId) {
      navigate(`/tasks?taskId=${notif.taskId}`);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">Notifications</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Real-time updates regarding task submissions, approvals, and review feedback
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={markAllAsRead}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:bg-gray-50 text-[#111111] text-xs font-medium rounded transition"
          >
            <CheckCheck className="w-3.5 h-3.5 text-brand-dark" />
            <span>Mark all as read</span>
          </button>
        )}
      </div>

      {/* Notification Stream */}
      {notifications.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-md p-8 text-center">
          <EmptyState
            title="No new notifications"
            description="You are all caught up with your latest project updates."
          />
        </div>
      ) : (
        <div className="bg-white rounded-md border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {notifications.map((notif) => (
            <div
              key={notif.id}
              onClick={() => handleNotificationClick(notif)}
              className={`p-3.5 transition cursor-pointer flex items-start gap-3 hover:bg-[#F7F7F8] ${
                !notif.read ? 'bg-purple-50/40' : ''
              }`}
            >
              <div className={`w-7 h-7 rounded flex items-center justify-center flex-shrink-0 mt-0.5 ${
                notif.type === 'CHANGES_REQUESTED' ? 'bg-red-100 text-red-700' :
                notif.type === 'TASK_APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                'bg-[#F3E8FF] text-brand-dark'
              }`}>
                {notif.type === 'CHANGES_REQUESTED' ? <AlertCircle className="w-4 h-4" /> :
                 notif.type === 'TASK_APPROVED' ? <CheckCircle2 className="w-4 h-4" /> :
                 <Bell className="w-4 h-4" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <h4 className={`text-xs ${!notif.read ? 'font-bold text-[#111111]' : 'font-semibold text-[#111111]'}`}>
                    {notif.title}
                  </h4>
                  <span className="text-[11px] text-[#6B7280] flex-shrink-0">
                    {notif.createdAt ? formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true }) : ''}
                  </span>
                </div>
                <p className="text-xs text-[#6B7280] leading-relaxed mb-1.5">
                  {notif.message}
                </p>
                <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
                  <span>{notif.createdAt ? format(new Date(notif.createdAt), 'dd MMM yyyy, HH:mm') : ''}</span>
                  {notif.taskId && (
                    <span className="text-brand-dark font-medium hover:underline">
                      View Task Details →
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

    </div>
  );
};

export default NotificationsPage;
