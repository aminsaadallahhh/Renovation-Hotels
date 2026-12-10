// Who may do what. Checked by the server for every action; the UI only uses it to hide buttons.
// admin (everything) · chef_chantier = « Manager » (edits rooms, not settings)
// · ouvrier (views, does the tasks of his trade, sends proofs)
// · client = hotel owner: ONLY the client portal (/client), never the internal data (defects, notes, workers, photos).
export const RULES = {
  manage_project: ['admin'],
  manage_structure: ['admin'], // floors, creating/deleting rooms, imports, plans, files, lists
  edit_rooms: ['admin', 'chef_chantier'], // edit a room and its characteristics, copy
  view_structure: ['admin', 'chef_chantier', 'ouvrier'],
  manage_planning: ['admin', 'chef_chantier'], // dates of the work lots (Planning)
  number_plans: ['admin', 'chef_chantier'], // floor plans: import, background, number, merge, delete (no room creation)
  inspect_room: ['admin', 'chef_chantier'],
  manage_users: ['admin'],
  view_dashboard: ['admin', 'chef_chantier', 'ouvrier'],
  view_client_portal: ['admin', 'client'], // progress only: percentages and statuses by phase, zone, room and lot
  view_audit: ['admin'],
  manage_defects: ['admin', 'chef_chantier'],
  verify_work: ['admin', 'chef_chantier'],
  do_work: ['ouvrier'],
  view_reports: ['admin', 'chef_chantier'],
} as const satisfies Record<string, readonly string[]>;

export type Permission = keyof typeof RULES;
export const PERMISSIONS = Object.keys(RULES) as Permission[];

export function can(role: string | null | undefined, action: Permission) {
  return !!role && (RULES[action] as readonly string[]).includes(role);
}

/** Roles an account may create or manage. */
export function manageableRoles(role: string): string[] {
  return role === 'admin' ? ['admin', 'chef_chantier', 'ouvrier', 'client'] : [];
}

export const READ_ONLY_ACTIONS = new Set<Permission>(['view_structure', 'view_reports', 'view_dashboard', 'view_client_portal']);
