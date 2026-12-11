// Shared rules for adding people, used by the owner's "Add member" form
// (POST /api/users) and by public sign-up (POST /api/auth/signup).
const bcrypt = require('bcryptjs');
const db = require('./db');

const DEPARTMENT_LABELS = {
  video_editing: 'Video Editing',
  graphic_design: 'Graphic Design',
  motion_graphics: 'Motion Graphics'
};
const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS);
const ROLES = ['manager', 'employee'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

// A simple initials avatar (inline SVG) so new members have a picture everywhere.
const PALETTE = ['#4C1D95', '#7C3AED', '#0F766E', '#B45309', '#BE185D', '#1D4ED8'];
const initialsAvatar = (name) => {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const color = PALETTE[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${color}"/><text x="48" y="60" font-family="Arial,sans-serif" font-size="38" font-weight="bold" fill="#fff" text-anchor="middle">${initials.replace(/[<&>"']/g, '')}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
};

const clean = (value, max = 120) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Validates input and returns { error } or { member } with cleaned fields.
const validateMember = (body) => {
  const member = {
    name: clean(body.name, 80),
    email: clean(body.email, 160).toLowerCase(),
    password: typeof body.password === 'string' ? body.password : '',
    role: clean(body.role),
    department: clean(body.department),
    title: clean(body.title, 80),
    managerId: clean(body.managerId)
  };

  if (!member.name) return { error: 'Name is required.' };
  if (!EMAIL_RE.test(member.email)) return { error: 'Enter a valid email address.' };
  if (member.password.length < MIN_PASSWORD) {
    return { error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }
  if (!ROLES.includes(member.role)) return { error: 'Role must be Manager or Employee.' };
  if (!DEPARTMENTS.includes(member.department)) {
    return { error: `Department must be one of: ${DEPARTMENTS.join(', ')}.` };
  }
  return { member };
};

// Picks who a new person reports to when none was chosen: employees go to an
// active manager in their department; managers, and employees of a team with no
// manager yet (a small agency run by the owner), report to an active owner.
const defaultManagerFor = async (role, department) => {
  if (role === 'employee') {
    const managers = await db.getUsers({ role: 'manager', department, isActive: true });
    if (managers[0]) return managers[0].id;
  }
  const owners = await db.getUsers({ role: 'owner', isActive: true });
  return owners[0]?.id || null;
};

// Creates the account. Returns { user } or { status, error }.
const createMember = async (member) => {
  let managerId = member.managerId || null;
  if (managerId) {
    const manager = await db.getUserById(managerId);
    // Employees can report to a manager or straight to an owner; managers report to an owner.
    const allowed = member.role === 'employee' ? ['manager', 'owner'] : ['owner'];
    if (!manager || !manager.isActive || !allowed.includes(manager.role)) {
      return { status: 400, error: `Reports-to must be an active ${allowed.join(' or ')}.` };
    }
  } else {
    managerId = await defaultManagerFor(member.role, member.department);
  }

  try {
    const user = await db.createUser({
      name: member.name,
      email: member.email,
      passwordHash: await bcrypt.hash(member.password, 10),
      role: member.role,
      department: member.department,
      managerId,
      avatarUrl: initialsAvatar(member.name),
      title: member.title || `${DEPARTMENT_LABELS[member.department]} ${member.role === 'manager' ? 'Manager' : 'Specialist'}`
    });
    return { user };
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN') return { status: 409, error: err.message };
    throw err;
  }
};

module.exports = { validateMember, createMember, DEPARTMENTS };
