const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// GET /api/analytics
router.get('/', async (req, res) => {
  const { role, id } = req.user;
  const now = new Date();

  // Filter tasks based on role visibility
  // (owners get every task; getTasks applies the employee/manager scoping)
  const tasks = await db.getTasks({ role, userId: id });
  const allTaskSummaries = await db.getTasks({}, { details: false });

  const total = tasks.length;
  const notStarted = tasks.filter(t => t.status === 'not_started').length;
  const inProgress = tasks.filter(t => t.status === 'in_progress').length;
  const sharedForApproval = tasks.filter(t => t.status === 'shared_for_approval').length;
  const changesRequested = tasks.filter(t => t.status === 'changes_requested').length;
  const finished = tasks.filter(t => t.status === 'finished').length;
  const overdue = tasks.filter(t => t.status !== 'finished' && new Date(t.deadline) < now).length;
  const urgent = tasks.filter(t => t.status !== 'finished' && t.urgency === 'high').length;

  // Status breakdown for Donut Chart
  const statusDistribution = [
    { name: 'Not Started', value: notStarted, color: '#94A3B8' },
    { name: 'In Progress', value: inProgress, color: '#A78BFA' },
    { name: 'For Approval', value: sharedForApproval, color: '#F59E0B' },
    { name: 'Changes Requested', value: changesRequested, color: '#EF4444' },
    { name: 'Finished', value: finished, color: '#10B981' }
  ];

  // Urgency breakdown
  const urgencyDistribution = [
    { name: 'Low', count: tasks.filter(t => t.urgency === 'low').length, color: '#10B981' },
    { name: 'Medium', count: tasks.filter(t => t.urgency === 'medium').length, color: '#F59E0B' },
    { name: 'High', count: tasks.filter(t => t.urgency === 'high').length, color: '#EF4444' }
  ];

  // Department breakdown
  const departmentDistribution = [
    { name: 'Video Editing', count: tasks.filter(t => t.type === 'video_editing').length, fill: '#4C1D95' },
    { name: 'Graphic Design', count: tasks.filter(t => t.type === 'graphic_design').length, fill: '#7C3AED' },
    { name: 'Motion Graphics', count: tasks.filter(t => t.type === 'motion_graphics').length, fill: '#A78BFA' }
  ];

  // Employee workload breakdown (for managers & owners)
  const employees = await db.getUsers({ role: 'employee', isActive: true });
  const employeeWorkload = employees.map(emp => {
    const empTasks = allTaskSummaries.filter(t => t.assignedTo === emp.id);
    const active = empTasks.filter(t => t.status !== 'finished').length;
    const completed = empTasks.filter(t => t.status === 'finished').length;
    return {
      id: emp.id,
      name: emp.name,
      department: emp.department,
      active,
      completed,
      total: empTasks.length
    };
  });

  // Recent activity stream (last 15 entries across visible tasks)
  const allActivity = [];
  tasks.forEach(task => {
    if (task.activity && Array.isArray(task.activity)) {
      task.activity.forEach(act => {
        allActivity.push({
          ...act,
          taskId: task.id,
          taskTitle: task.title
        });
      });
    }
  });

  allActivity.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const recentActivity = allActivity.slice(0, 15);

  return res.json({
    success: true,
    summary: {
      total,
      notStarted,
      inProgress,
      sharedForApproval,
      changesRequested,
      finished,
      overdue,
      urgent,
      activeEmployees: employees.filter(e => e.isActive).length,
      activeManagers: (await db.getUsers({ role: 'manager', isActive: true })).length
    },
    charts: {
      statusDistribution,
      urgencyDistribution,
      departmentDistribution,
      employeeWorkload
    },
    recentActivity
  });
});

module.exports = router;
