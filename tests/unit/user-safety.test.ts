import { describe, it, expect } from 'vitest';
import { validateUserManagementMutation } from '@/lib/user-safety';

describe('Task 7: Admin Role Boundaries & Last-Superadmin Protection (S1-DEV-05, S1-DEV-06)', () => {
  it('allows Superadmin (regardless of display name) to edit another Superadmin when >=2 exist', () => {
    const res = validateUserManagementMutation({
      actorId: 'sa-1',
      actorRole: 'Superadmin',
      targetUserId: 'sa-2',
      targetCurrentRole: 'Superadmin',
      nextRole: 'Superadmin',
      action: 'edit',
      activeSuperadminCount: 2,
    });
    expect(res.allowed).toBe(true);
  });

  it('blocks Admin from creating, editing, blocking, or promoting to Admin/Superadmin', () => {
    expect(
      validateUserManagementMutation({
        actorId: 'adm-1',
        actorRole: 'Admin',
        targetUserId: 'sa-1',
        targetCurrentRole: 'Superadmin',
        action: 'edit',
        activeSuperadminCount: 1,
      }).allowed
    ).toBe(false);

    expect(
      validateUserManagementMutation({
        actorId: 'adm-1',
        actorRole: 'Admin',
        targetUserId: 'adm-2',
        targetCurrentRole: 'Admin',
        action: 'edit',
        activeSuperadminCount: 1,
      }).allowed
    ).toBe(false);

    expect(
      validateUserManagementMutation({
        actorId: 'adm-1',
        actorRole: 'Admin',
        targetUserId: 'usr-1',
        targetCurrentRole: 'User',
        nextRole: 'Admin',
        action: 'edit',
        activeSuperadminCount: 1,
      }).allowed
    ).toBe(false);

    expect(
      validateUserManagementMutation({
        actorId: 'adm-1',
        actorRole: 'Admin',
        targetUserId: 'new-user',
        targetCurrentRole: 'Admin',
        nextRole: 'Admin',
        action: 'create',
        activeSuperadminCount: 1,
      }).allowed
    ).toBe(false);
  });

  it('allows Admin to manage standard User accounts', () => {
    expect(
      validateUserManagementMutation({
        actorId: 'adm-1',
        actorRole: 'Admin',
        targetUserId: 'usr-1',
        targetCurrentRole: 'User',
        nextRole: 'User',
        action: 'edit',
        activeSuperadminCount: 1,
      }).allowed
    ).toBe(true);
  });

  it('prevents demoting or blocking the last remaining Superadmin', () => {
    const demoteRes = validateUserManagementMutation({
      actorId: 'sa-1',
      actorRole: 'Superadmin',
      targetUserId: 'sa-1',
      targetCurrentRole: 'Superadmin',
      nextRole: 'Admin',
      action: 'edit',
      activeSuperadminCount: 1,
    });
    expect(demoteRes.allowed).toBe(false);
    expect(demoteRes.error).toMatch(/last remaining Superadmin/i);

    const blockRes = validateUserManagementMutation({
      actorId: 'sa-2',
      actorRole: 'Superadmin',
      targetUserId: 'sa-1',
      targetCurrentRole: 'Superadmin',
      action: 'block',
      activeSuperadminCount: 1,
    });
    expect(blockRes.allowed).toBe(false);
  });

  it('prevents an actor from blocking or demoting themselves even when other Superadmins exist', () => {
    const selfBlock = validateUserManagementMutation({
      actorId: 'sa-1',
      actorRole: 'Superadmin',
      targetUserId: 'sa-1',
      targetCurrentRole: 'Superadmin',
      action: 'block',
      activeSuperadminCount: 2,
    });
    expect(selfBlock.allowed).toBe(false);

    const selfDemote = validateUserManagementMutation({
      actorId: 'sa-1',
      actorRole: 'Superadmin',
      targetUserId: 'sa-1',
      targetCurrentRole: 'Superadmin',
      nextRole: 'User',
      action: 'edit',
      activeSuperadminCount: 2,
    });
    expect(selfDemote.allowed).toBe(false);
  });
});
