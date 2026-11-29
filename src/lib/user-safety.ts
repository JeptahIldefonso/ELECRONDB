import type { UserRole } from './types';

export interface UserMutationValidationInput {
  actorId: string;
  actorRole: UserRole | string;
  targetUserId: string;
  targetCurrentRole: UserRole | string;
  nextRole?: UserRole | string;
  action: 'create' | 'edit' | 'block' | 'rights';
  activeSuperadminCount: number;
}

function norm(role?: string | null): 'superadmin' | 'admin' | 'user' {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'superadmin') return 'superadmin';
  if (r === 'admin') return 'admin';
  return 'user';
}

/**
 * Enforces Sprint 1 RBAC boundaries and last-Superadmin safety guards:
 * 1. Only Superadmin & Admin may manage accounts; standard Users are refused.
 * 2. Admins may only manage standard User accounts (cannot modify Superadmins/Admins or promote/create Admins).
 * 3. No actor may block or demote themselves.
 * 4. The last remaining Superadmin cannot be blocked or demoted.
 */
export function validateUserManagementMutation(
  input: UserMutationValidationInput
): { allowed: boolean; error?: string } {
  const actor = norm(input.actorRole);
  const target = norm(input.targetCurrentRole);
  const next = input.nextRole !== undefined ? norm(input.nextRole) : target;

  if (actor !== 'superadmin' && actor !== 'admin') {
    return { allowed: false, error: 'Access denied: Administrator privileges required.' };
  }

  if (actor === 'admin') {
    if (target === 'superadmin') {
      return { allowed: false, error: 'Administrators cannot modify Superadmin accounts.' };
    }
    if (target === 'admin') {
      return { allowed: false, error: 'Administrators may manage standard User accounts only.' };
    }
    if (next === 'admin' || next === 'superadmin') {
      return { allowed: false, error: 'Only Superadmin can assign Admin or Superadmin roles.' };
    }
  }

  // Superadmin promotion is restricted even when role field is submitted
  if (next === 'superadmin' && target !== 'superadmin' && actor !== 'superadmin') {
    return { allowed: false, error: 'Only Superadmin can manage Superadmin roles.' };
  }

  if (target === 'superadmin') {
    const isRemovingSuperadmin =
      input.action === 'block' || (input.action === 'edit' && next !== 'superadmin');

    if (isRemovingSuperadmin && input.activeSuperadminCount <= 1) {
      return {
        allowed: false,
        error: 'Cannot demote or disable the last remaining Superadmin.',
      };
    }
  }

  const isSelf = Boolean(input.actorId && input.targetUserId && input.actorId === input.targetUserId);
  if (isSelf && input.action === 'block') {
    return { allowed: false, error: 'You cannot block your own active account.' };
  }

  if (isSelf && target === 'superadmin' && next !== 'superadmin') {
    return { allowed: false, error: 'You cannot demote your own Superadmin account.' };
  }

  return { allowed: true };
}
