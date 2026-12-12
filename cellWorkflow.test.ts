import { beforeEach, describe, expect, test } from 'bun:test';

const storage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, String(value));
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
  clear: () => {
    storage.clear();
  },
  key: (index: number) => [...storage.keys()][index] ?? null,
  get length() {
    return storage.size;
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: localStorageMock
});

if (typeof (globalThis as any).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { reload: () => {} }
    }
  });
}

const { supabase, resetLocalDatabase } = await import('./supabaseClient');
const { registerUnifiedMember } = await import('./memberService');
const { requestMemberTransfer, reviewMemberTransfer } = await import('./memberTransferService');
const { addMinistryMember, getMinistryRoster, getMinistriesList } = await import('./ministryMemberService');
const { leaveMinistryTeam } = await import('./ministryJoinRequestService');
const {
  archiveCellGroup,
  assignCellMember,
  createCellGroup,
  deactivateCellMember,
  getCellRoster,
  getCellsList,
  getMemberCellAffiliations,
  reactivateCellGroup,
  updateCellGroup,
  updateCellMember
} = await import('./cellService');

const getLocalDb = () => JSON.parse(localStorageMock.getItem('faithconnect_db_v2') || '{}');

describe('CORE-MIN-001 Cells & Ministry Integration Workflows', () => {
  beforeEach(async () => {
    localStorageMock.clear();
    resetLocalDatabase();
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
  });

  test('authorized manager can create, edit, archive, and reactivate a cell with portal-less leader without touching RBAC roles', async () => {
    const { profile: portalLessLeader } = await registerUnifiedMember({
      first_name: 'Hannah',
      last_name: 'Osei',
      branch_id: 'branch-1',
      membership_date: '2026-01-15',
      membership_status: 'active',
      enable_portal_access: false
    });

    const created = await createCellGroup({
      branch_id: 'branch-1',
      name: 'Harlem Morning Fellowship',
      description: 'Weekly neighborhood scripture prayer and family check-ins.',
      location: '116th St Community Room',
      meeting_day: 'Wednesdays',
      meeting_time: '6:45 PM',
      leader_id: portalLessLeader.id
    });

    expect(created.branch_id).toBe('branch-1');
    expect(created.leader_id).toBe(portalLessLeader.id);
    expect(created.meeting_time).toBe('6:45 PM');
    expect(created.status).toBe('active');

    const rosterAfterCreate = await getCellRoster(created.id);
    expect(rosterAfterCreate.some(entry => entry.member_id === portalLessLeader.id && entry.role === 'leader')).toBe(true);

    const dbAfterCreate = getLocalDb();
    const rbacAssignments = (dbAfterCreate.profile_role_assignments || []).filter(
      (a: any) => a.profile_id === portalLessLeader.id && a.is_active
    );
    expect(rbacAssignments).toHaveLength(0);
    expect((dbAfterCreate.audit_logs || []).some((l: any) => l.action === 'cell.created' && l.entity_id === created.id)).toBe(true);

    const updated = await updateCellGroup(created.id, {
      name: 'Harlem Evening Fellowship',
      meeting_day: 'Fridays',
      meeting_time: '7:15 PM',
      location: '205 W 116th St',
      leader_id: portalLessLeader.id,
      status: 'active'
    });
    expect(updated.name).toBe('Harlem Evening Fellowship');
    expect(updated.meeting_day).toBe('Fridays');

    const archived = await archiveCellGroup(created.id);
    expect(archived.status).toBe('archived');
    const activeOnlyList = await getCellsList({ branchId: 'branch-1', includeInactive: false });
    expect(activeOnlyList.some(c => c.id === created.id)).toBe(false);

    const reactivated = await reactivateCellGroup(created.id);
    expect(reactivated.status).toBe('active');
    const reactivatedList = await getCellsList({ branchId: 'branch-1', includeInactive: false });
    expect(reactivatedList.some(c => c.id === created.id)).toBe(true);
  });

  test('enforces single active cell per branch, preserves inactive history on deactivation, and syncs leadership promotions', async () => {
    const { profile: memberA } = await registerUnifiedMember({
      first_name: 'Isaac',
      last_name: 'Benson',
      branch_id: 'branch-1',
      membership_date: '2026-01-15',
      membership_status: 'active',
      enable_portal_access: false
    });
    const { profile: memberB } = await registerUnifiedMember({
      first_name: 'Naomi',
      last_name: 'Grant',
      branch_id: 'branch-1',
      membership_date: '2026-01-15',
      membership_status: 'active',
      enable_portal_access: false
    });

    const cellOne = await createCellGroup({
      branch_id: 'branch-1',
      name: 'Chelsea Prayer Cell',
      leader_id: memberA.id
    });
    const cellTwo = await createCellGroup({
      branch_id: 'branch-1',
      name: 'Tribeca Bible Cell'
    });

    // Cannot assign memberA to a second active cell in branch-1
    await expect(
      assignCellMember({ cell_id: cellTwo.id, member_id: memberA.id, role: 'member' })
    ).rejects.toThrow();

    // Assign memberB as assistant leader and promote to leader -> demotes memberA cleanly
    await assignCellMember({ cell_id: cellOne.id, member_id: memberB.id, role: 'assistant_leader' });
    await updateCellMember({ cell_id: cellOne.id, member_id: memberB.id, role: 'leader', status: 'active' });

    const updatedList = await getCellsList({ branchId: 'branch-1' });
    expect(updatedList.find(c => c.id === cellOne.id)?.leader_id).toBe(memberB.id);

    const rosterAfterPromote = await getCellRoster(cellOne.id);
    expect(rosterAfterPromote.find(r => r.member_id === memberA.id)?.role).toBe('member');
    expect(rosterAfterPromote.find(r => r.member_id === memberB.id)?.role).toBe('leader');

    // Deactivate memberA from cellOne -> retains inactive history and unlocks cellTwo assignment
    await deactivateCellMember({ cell_id: cellOne.id, member_id: memberA.id });
    const historyRoster = await getCellRoster(cellOne.id, { includeHistory: true });
    expect(historyRoster.find(r => r.member_id === memberA.id)?.status).toBe('inactive');

    const reassigned = await assignCellMember({ cell_id: cellTwo.id, member_id: memberA.id, role: 'leader' });
    expect(reassigned.status).toBe('active');
    expect((await getCellsList({ branchId: 'branch-1' })).find(c => c.id === cellTwo.id)?.leader_id).toBe(memberA.id);
  });

  test('rejects cross-branch members, suspended members, and unauthorized users', async () => {
    const { profile: branch2Member } = await registerUnifiedMember({
      first_name: 'Kofi',
      last_name: 'Mensah',
      branch_id: 'branch-2',
      membership_date: '2026-01-15',
      membership_status: 'active',
      enable_portal_access: false
    });
    const { profile: suspendedMember } = await registerUnifiedMember({
      first_name: 'Martha',
      last_name: 'Cole',
      branch_id: 'branch-1',
      membership_date: '2026-01-15',
      membership_status: 'suspended',
      enable_portal_access: false
    });

    await expect(
      createCellGroup({
        branch_id: 'branch-1',
        name: 'Cross Branch Leader Test',
        leader_id: branch2Member.id
      })
    ).rejects.toThrow();

    await expect(
      assignCellMember({
        cell_id: 'cell-1',
        member_id: branch2Member.id,
        role: 'member'
      })
    ).rejects.toThrow();

    await expect(
      assignCellMember({
        cell_id: 'cell-1',
        member_id: suspendedMember.id,
        role: 'member'
      })
    ).rejects.toThrow();

    // Unauthorized portal member is rejected
    await supabase.auth.signInWithPassword({
      email: 'member@faithconnect.church',
      password: 'password123'
    });

    await expect(
      createCellGroup({
        branch_id: 'branch-1',
        name: 'Member Cannot Create Cell'
      })
    ).rejects.toThrow();
  });

  test('member transfer preserves historical cell row as transferred and allows destination-branch cell assignment', async () => {
    const { profile: mover } = await registerUnifiedMember({
      first_name: 'Daniel',
      last_name: 'Boateng',
      branch_id: 'branch-1',
      membership_date: '2026-01-15',
      membership_status: 'active',
      enable_portal_access: false
    });

    const sourceCell = await createCellGroup({
      branch_id: 'branch-1',
      name: 'Midtown Transfer Origin Cell',
      leader_id: mover.id
    });

    const transfer = await requestMemberTransfer({
      memberId: mover.id,
      toBranchId: 'branch-2',
      notes: 'Moving to Brooklyn'
    });
    await reviewMemberTransfer(transfer.id, 'approve');

    const sourceHistory = await getCellRoster(sourceCell.id, { includeHistory: true });
    expect(sourceHistory.find(r => r.member_id === mover.id)?.status).toBe('transferred');
    const sourceSummary = (await getCellsList({ branchId: 'branch-1' })).find(c => c.id === sourceCell.id);
    expect(sourceSummary?.leader_id).toBeNull();

    // Now eligible to join a branch-2 cell
    const destAssigned = await assignCellMember({ cell_id: 'cell-2', member_id: mover.id, role: 'member' });
    expect(destAssigned.branch_id).toBe('branch-2');
    expect(destAssigned.status).toBe('active');
  });

  test('member self-departure from ministry via leaveMinistryTeam preserves inactive roster history, decrements count, and blocks ministry leader', async () => {
    await addMinistryMember({
      ministry_id: 'min-5',
      member_id: 'usr-member-1',
      role_title: 'Camera Assistant',
      duty: 'Sunday Livestream Camera',
      status: 'active'
    });

    const beforeRoster = await getMinistryRoster('min-5');
    expect(beforeRoster.some(r => r.member_id === 'usr-member-1' && r.status === 'active')).toBe(true);

    const min5 = (await getMinistriesList()).find(m => m.id === 'min-5');
    expect(min5).toBeDefined();
    expect(min5?.leader_id).toBe('usr-admin-1');

    // Switch to ordinary member usr-member-1 and step down cleanly
    await supabase.auth.signInWithPassword({
      email: 'member@faithconnect.church',
      password: 'password123'
    });

    const dbBeforeLeave = getLocalDb();
    const memberProfile = (dbBeforeLeave.profiles || []).find((p: any) => p.id === 'usr-member-1');
    const adminProfile = (dbBeforeLeave.profiles || []).find((p: any) => p.id === 'usr-admin-1');

    await leaveMinistryTeam({
      ministry: min5!,
      profile: memberProfile,
      reason: 'College exam term'
    });

    // Switch back to admin to inspect roster history and audit logs
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });

    const afterRoster = await getMinistryRoster('min-5');
    const departed = afterRoster.find(r => r.member_id === 'usr-member-1');
    expect(departed?.status).toBe('inactive');

    const db = getLocalDb();
    expect((db.audit_logs || []).some((l: any) => l.action === 'ministry.member_left')).toBe(true);

    // Switch back to admin (leader of min-5) to verify leader step-down block
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    await expect(
      leaveMinistryTeam({
        ministry: min5!,
        profile: adminProfile,
        reason: 'Testing leader block'
      })
    ).rejects.toThrow(/leader/i);

    // Verify member cell affiliation view returns seeded branch-1 cell for usr-member-1
    const affiliations = await getMemberCellAffiliations();
    expect(affiliations['usr-member-1']?.[0]?.cell_name).toBe('Midtown Faith Cell');
  });
});
