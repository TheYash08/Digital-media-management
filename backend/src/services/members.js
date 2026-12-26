// Shared rules for adding people: the owner's "Add member" form (POST /api/users),
// public sign-up as a Freelancer or Agency owner (POST /api/auth/signup), invite
// links (routes/invites.routes.js) and editing your own profile.
const db = require('./db');
const { checkPassword, hashPassword } = require('./passwords');
const mailer = require('./mailer');

const DEPARTMENT_LABELS = {
  video_editing: 'Video Editing',
  graphic_design: 'Graphic Design',
  motion_graphics: 'Motion Graphics'
};
const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS);
const ROLES = ['manager', 'employee'];
const ACCOUNT_TYPES = { freelancer: 'Freelancer', agency: 'Agency owner' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A simple initials avatar (inline SVG) so new members have a picture everywhere.
const PALETTE = ['#4C1D95', '#7C3AED', '#0F766E', '#B45309', '#BE185D', '#1D4ED8'];
const initialsAvatar = (name) => {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const color = PALETTE[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${color}"/><text x="48" y="60" font-family="Arial,sans-serif" font-size="38" font-weight="bold" fill="#fff" text-anchor="middle">${initials.replace(/[<&>"']/g, '')}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
};

// Whether this person still has to click the link in their confirmation email.
const mustConfirmEmail = (user) => mailer.enabled() && !user.emailVerifiedAt;
// Your own account, as the app gets to see it.
const selfView = ({ passwordHash, ...user }) => ({ ...user, mustConfirmEmail: mustConfirmEmail(user) });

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
  const weak = checkPassword(member.password, member);
  if (weak) return { error: weak };
  if (!ROLES.includes(member.role)) return { error: 'Role must be Project Leader or Team member.' };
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

const defaultTitle = (member) => {
  const dept = DEPARTMENT_LABELS[member.department];
  if (member.role === 'manager') return dept ? `${dept} Project Leader` : 'Project Leader';
  return dept ? `${dept} Specialist` : 'Team member';
};

// Public sign-up: freelancers (usually a team of 1 to 3, no managers) and agency
// owners. Both become the owner of their account. No department is asked for.
const validateSignup = (body) => {
  const member = {
    name: clean(body.name, 80),
    email: clean(body.email, 160).toLowerCase(),
    password: typeof body.password === 'string' ? body.password : '',
    accountType: clean(body.accountType),
    role: 'owner'
  };
  if (!member.name) return { error: 'Name is required.' };
  if (!EMAIL_RE.test(member.email)) return { error: 'Enter a valid email address.' };
  const weak = checkPassword(member.password, member);
  if (weak) return { error: weak };
  if (!ACCOUNT_TYPES[member.accountType]) return { error: 'Choose Freelancer or Agency owner.' };
  return { member };
};

// An owner's invite: the member's details, filled in ahead. No password, the
// member picks their own when they open the link.
const validateInvite = (body) => {
  const invite = {
    name: clean(body.name, 80),
    email: clean(body.email, 160).toLowerCase(),
    role: clean(body.role) || 'employee',
    department: clean(body.department),
    title: clean(body.title, 80),
    managerId: clean(body.managerId)
  };
  if (!invite.name) return { error: 'Name is required.' };
  if (!EMAIL_RE.test(invite.email)) return { error: 'Enter a valid email address.' };
  if (!ROLES.includes(invite.role)) return { error: 'Role must be Project Leader or Team member.' };
  if (invite.department && !DEPARTMENTS.includes(invite.department)) {
    return { error: `Department must be one of: ${DEPARTMENTS.join(', ')}.` };
  }
  if (invite.role === 'manager') invite.managerId = '';
  return { invite };
};

// Editing your own profile: name, email and job title.
const validateProfile = (body) => {
  const profile = {};
  if (body.name !== undefined) {
    profile.name = clean(body.name, 80);
    if (!profile.name) return { error: 'Name is required.' };
  }
  if (body.email !== undefined) {
    profile.email = clean(body.email, 160).toLowerCase();
    if (!EMAIL_RE.test(profile.email)) return { error: 'Enter a valid email address.' };
  }
  if (body.title !== undefined) profile.title = clean(body.title, 80);
  if (!Object.keys(profile).length) return { error: 'Nothing to change.' };
  return { profile };
};

// Checks who an invited person will report to. Returns an error message or null.
const checkReportsTo = async (role, managerId) => {
  if (!managerId) return null;
  const manager = await db.getUserById(managerId);
  const allowed = role === 'employee' ? ['manager', 'owner'] : ['owner'];
  if (!manager || !manager.isActive || !allowed.includes(manager.role)) {
    return `Reports-to must be an active ${allowed.join(' or ')}.`;
  }
  return null;
};

// Public sign-up: the account and its own new workspace. Returns { user } or { status, error }.
const createOwner = async (member) => {
  try {
    const user = await db.createWorkspaceOwner({
      name: member.name,
      email: member.email,
      passwordHash: await hashPassword(member.password),
      avatarUrl: initialsAvatar(member.name),
      title: ACCOUNT_TYPES[member.accountType],
      accountType: member.accountType
    });
    return { user };
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN') return { status: 409, error: err.message };
    throw err;
  }
};

// Adds someone to the current workspace. Returns { user } or { status, error }.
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
      passwordHash: await hashPassword(member.password),
      role: member.role,
      department: member.department,
      managerId,
      avatarUrl: initialsAvatar(member.name),
      title: member.title || defaultTitle(member),
      restore: member.restore,
      verified: member.verified
    });
    return { user };
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN') return { status: 409, error: err.message };
    throw err;
  }
};

module.exports = {
  selfView, mustConfirmEmail,
  validateMember, validateSignup, validateInvite, validateProfile, checkReportsTo, createMember, createOwner,
  initialsAvatar, DEPARTMENTS, ACCOUNT_TYPES
};
