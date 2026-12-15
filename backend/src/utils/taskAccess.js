const db = require('../services/db');

// Whether a user may act on a task. Owners see everything, employees only
// their own tasks, and managers tasks they manage, created, or that are
// assigned to someone they manage.
const canAccessTask = async (user, task) => {
  if (user.role === 'owner') return true;
  if (user.role === 'employee') return task.assignedTo === user.id;
  if (user.role === 'manager') {
    if (task.managerId === user.id || task.createdBy === user.id) return true;
    const assignee = task.assignedTo ? await db.getUserById(task.assignedTo) : null;
    return !!assignee && assignee.managerId === user.id;
  }
  return false;
};

module.exports = { canAccessTask };
