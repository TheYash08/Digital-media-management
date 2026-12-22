// What each stored role is called on screen. The 'manager' role is shown as
// Project Leader: they brief, assign and approve work like the owner.
export const ROLE_LABELS = { owner: 'Owner', manager: 'Project Leader', employee: 'Team member' };

export const roleLabel = (role) => ROLE_LABELS[role] || role || '';
