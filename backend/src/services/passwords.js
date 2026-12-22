// Password rules, used everywhere a password is chosen: sign-up, invite links,
// the owner's "Add member" form and "Change password".
//
// Long passwords matter more than symbols, so the rules are: at least 10
// characters, a letter and a number, not one of the most-used passwords, and
// not built from the person's own name or email.
const bcrypt = require('bcryptjs');

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;
const BCRYPT_COST = 12;

// The most common leaked passwords that would otherwise pass the rules above.
const COMMON = new Set([
  'password1', 'password12', 'password123', 'password1234', 'passw0rd123', 'qwerty123', 'qwerty1234',
  'qwertyuiop1', '1q2w3e4r5t', '1qaz2wsx3edc', 'abc1234567', 'abcd123456', 'iloveyou12', 'iloveyou123',
  'welcome123', 'welcome1234', 'admin12345', 'admin123456', 'letmein123', 'monkey1234', 'dragon1234',
  'football123', 'baseball123', 'sunshine123', 'princess123', 'trustno123', 'zaq12wsxcv', 'asdfghjkl1',
  'asdf123456', 'test123456', 'changeme123', 'secret1234', 'p@ssw0rd123', 'india12345', 'india@123',
  'velnox12345', 'video123456', 'editor12345', 'studio12345', 'agency12345'
]);

const SEQUENCES = ['0123456789', '1234567890', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl'];

// Returns an error message, or null when the password is good enough.
const checkPassword = (password, { name = '', email = '' } = {}) => {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return `Use at least ${MIN_PASSWORD} characters for your password.`;
  }
  if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters for your password.`;
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Your password needs at least one letter and one number.';
  }
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'That password is too common. Pick something only you would use.';
  if (/^(.)\1+$/.test(password) || new Set(lower).size < 4) {
    return 'That password is too easy to guess. Mix more different characters.';
  }
  if (SEQUENCES.some((seq) => seq.includes(lower.replace(/[^a-z0-9]/g, '')) && lower.length <= seq.length)) {
    return 'That password is too easy to guess. Avoid simple sequences.';
  }
  const personal = [
    ...String(email).toLowerCase().split('@')[0].split(/[^a-z0-9]+/),
    ...String(name).toLowerCase().split(/\s+/)
  ].filter((part) => part.length >= 4);
  if (personal.some((part) => lower.includes(part))) {
    return "Don't use your name or email in your password.";
  }
  return null;
};

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);

// Compared even when there is no account, so a missing account takes as long
// to answer as a wrong password and the timing gives nothing away.
const DUMMY_HASH = bcrypt.hashSync('velnox-no-such-account', BCRYPT_COST);
const verifyPassword = async (password, hash) => {
  try {
    return await bcrypt.compare(String(password || ''), hash || DUMMY_HASH) && !!hash;
  } catch {
    return false;
  }
};

module.exports = { MIN_PASSWORD, MAX_PASSWORD, checkPassword, hashPassword, verifyPassword };
