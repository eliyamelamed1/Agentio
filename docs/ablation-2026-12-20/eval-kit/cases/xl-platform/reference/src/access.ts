export type Role = 'admin' | 'editor' | 'viewer';
export type Action = 'read' | 'write' | 'admin';

const ALLOWED: Record<Role, Action[]> = { admin: ['read', 'write', 'admin'], editor: ['read', 'write'], viewer: ['read'] };
export const can = (role: Role, action: Action) => ALLOWED[role].includes(action);
