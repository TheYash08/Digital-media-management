const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// GET /api/analytics
// Counted in the database (not by loading every task), and kept for a few
// seconds per person, since every dashboard visit asks for it.
const CACHE_MS = 15 * 1000;
const cache = new Map(); // `${role}:${id}` -> { at, body }

router.get('/', async (req, res) => {
  const { role, id } = req.user;
  const key = `${role}:${id}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return res.json(hit.body);

  const scope = { role, userId: id };
  const [s, workload, employees, managers, recentActivity] = await Promise.all([
    db.taskStats(scope),
    db.workloadByAssignee(),
    db.getUsers({ role: 'employee', isActive: true }),
    db.getUsers({ role: 'manager', isActive: true }),
    db.recentActivity(scope, 15)
  ]);

  const body = {
    success: true,
    summary: {
      total: s.total,
      notStarted: s.not_started,
      inProgress: s.in_progress,
      sharedForApproval: s.shared_for_approval,
      changesRequested: s.changes_requested,
      finished: s.finished,
      overdue: s.overdue,
      urgent: s.urgent,
      activeEmployees: employees.length,
      activeManagers: managers.length
    },
    charts: {
      statusDistribution: [
        { name: 'Not Started', value: s.not_started, color: '#94A3B8' },
        { name: 'In Progress', value: s.in_progress, color: '#A78BFA' },
        { name: 'For Approval', value: s.shared_for_approval, color: '#F59E0B' },
        { name: 'Changes Requested', value: s.changes_requested, color: '#EF4444' },
        { name: 'Finished', value: s.finished, color: '#10B981' }
      ],
      urgencyDistribution: [
        { name: 'Low', count: s.u_low, color: '#10B981' },
        { name: 'Medium', count: s.u_medium, color: '#F59E0B' },
        { name: 'High', count: s.u_high, color: '#EF4444' }
      ],
      departmentDistribution: [
        { name: 'Video Editing', count: s.t_video, fill: '#4C1D95' },
        { name: 'Graphic Design', count: s.t_graphic, fill: '#7C3AED' },
        { name: 'Motion Graphics', count: s.t_motion, fill: '#A78BFA' }
      ],
      employeeWorkload: employees.map((emp) => {
        const w = workload.get(emp.id) || { total: 0, active: 0, completed: 0 };
        return { id: emp.id, name: emp.name, department: emp.department, active: w.active, completed: w.completed, total: w.total };
      })
    },
    recentActivity
  };
  cache.set(key, { at: Date.now(), body });
  if (cache.size > 500) cache.clear();
  return res.json(body);
});

module.exports = router;
