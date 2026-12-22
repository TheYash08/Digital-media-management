// Whether a user may act on a task. Owners and Project Leaders (stored as
// 'manager') run the work, so they can open every task in their workspace;
// team members (employees) only the tasks assigned to them.
const canAccessTask = async (user, task) => {
  if (user.role === 'owner' || user.role === 'manager') return true;
  return user.role === 'employee' && task.assignedTo === user.id;
};

module.exports = { canAccessTask };
