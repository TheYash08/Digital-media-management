const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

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
  const users = await db.getUsers({ role, department, managerId });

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

// GET /api/users/:id
router.get('/:id', async (req, res) => {
  const user = await db.getUserById(req.params.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  return res.json({ success: true, user: sanitizeUser(user, req.user) });
});

module.exports = router;
