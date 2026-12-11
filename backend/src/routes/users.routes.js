const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { validateMember, createMember } = require('../services/members');

router.use(authenticateToken);

// Strip secrets, and hide other people's email addresses from employees.
const sanitizeUser = (user, viewer) => {
  const { passwordHash, ...safe } = user;
  if (viewer.role === 'employee' && user.id !== viewer.id) {
    delete safe.email;
  }
  return safe;
};

// GET /api/users (List all users or filtered by role/department)
router.get('/', async (req, res) => {
  const { role, department, managerId } = req.query;
  // Removed (deactivated) members are left out.
  const users = await db.getUsers({ role, department, managerId, isActive: true });

  const safeUsers = users.map(u => sanitizeUser(u, req.user));

  return res.json({
    success: true,
    count: safeUsers.length,
    users: safeUsers
  });
});

// GET /api/users/team (Team hierarchy with workloads)
router.get('/team', async (req, res) => {
  const allUsers = await db.getUsers({ isActive: true });
  const allTasks = await db.getTasks({}, { details: false });

  const userWithWorkload = allUsers.map(u => {
    const safe = sanitizeUser(u, req.user);
    const userTasks = allTasks.filter(t => t.assignedTo === u.id);
    const activeTasks = userTasks.filter(t => t.status !== 'finished');
    const completedTasks = userTasks.filter(t => t.status === 'finished');
    const overdueTasks = activeTasks.filter(t => new Date(t.deadline) < new Date());

    return {
      ...safe,
      taskStats: {
        total: userTasks.length,
        active: activeTasks.length,
        review: userTasks.filter(t => t.status === 'shared_for_approval').length,
        completed: completedTasks.length,
        overdue: overdueTasks.length
      }
    };
  });

  const managers = userWithWorkload.filter(u => u.role === 'manager');
  const employees = userWithWorkload.filter(u => u.role === 'employee');
  const owners = userWithWorkload.filter(u => u.role === 'owner');

  return res.json({
    success: true,
    owners,
    managers,
    employees,
    all: userWithWorkload
  });
});

// POST /api/users (Owner adds a manager or employee)
router.post('/', requireRole(['owner']), async (req, res) => {
  const { error, member } = validateMember(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });

  const result = await createMember(member);
  if (result.error) return res.status(result.status).json({ success: false, message: result.error });

  return res.status(201).json({
    success: true,
    message: `${result.user.name} was added to the team.`,
    user: sanitizeUser(result.user, req.user)
  });
});

// DELETE /api/users/:id (Owner removes a manager or employee)
router.delete('/:id', requireRole(['owner']), async (req, res) => {
  const target = await db.getUserById(req.params.id);
  if (!target || !target.isActive) {
    return res.status(404).json({ success: false, message: 'Team member not found.' });
  }
  if (target.id === req.user.id || target.role === 'owner') {
    return res.status(400).json({ success: false, message: 'Owners cannot be removed.' });
  }

  // A removed manager's people and open reviews move to the owner doing the removal.
  const result = await db.deactivateUser(target.id, req.user.id);
  const handedOver = [];
  if (result?.reports) handedOver.push(`${result.reports} team member${result.reports === 1 ? '' : 's'}`);
  if (result?.tasks) handedOver.push(`${result.tasks} open task${result.tasks === 1 ? '' : 's'}`);
  return res.json({
    success: true,
    reassigned: { reports: result?.reports || 0, tasks: result?.tasks || 0 },
    message: handedOver.length
      ? `${target.name} was removed. ${handedOver.join(' and ')} now report to you.`
      : `${target.name} was removed from the team.`
  });
});

// GET /api/users/:id
router.get('/:id', async (req, res) => {
  const user = await db.getUserById(req.params.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  return res.json({ success: true, user: sanitizeUser(user, req.user) });
});

module.exports = router;
