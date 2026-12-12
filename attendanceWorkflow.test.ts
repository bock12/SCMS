import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    values.set(key, String(value));
  },
  removeItem(key: string) {
    values.delete(key);
  },
  clear() {
    values.clear();
  },
  key(index: number) {
    return [...values.keys()][index] ?? null;
  },
  get length() {
    return values.size;
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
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

const { resetLocalDatabase, supabase } = await import('./supabaseClient');
const {
  closeAttendanceSession,
  correctMemberAttendance,
  createAttendanceSession,
  getAttendanceAuditHistory,
  getAttendanceRecords,
  getAttendanceSessions,
  recordMemberAttendance,
  reopenAttendanceSession
} = await import('./attendanceService');
const { createChurchEvent } = await import('./eventManagementService');

async function signInAs(email: string) {
  const res = await supabase.auth.signInWithPassword({ email, password: 'password123' });
  expect(res.error).toBeNull();
  return res.data.user;
}

describe('CORE-ATT-001 attendance workflow and audit lifecycle', () => {
  beforeEach(() => {
    memoryStorage.clear();
    resetLocalDatabase();
  });

  test('validates required inputs cleanly before issuing RPC mutations', async () => {
    await expect(
      createAttendanceSession({ branchId: '', title: 'Sunday Service' })
    ).rejects.toThrow(/Select a branch/);

    await expect(
      createAttendanceSession({ branchId: 'branch-1', title: '   ' })
    ).rejects.toThrow(/Enter a title/);

    await expect(
      recordMemberAttendance({ sessionId: 'sess-1', memberId: 'usr-member-1', status: 'invalid' as any })
    ).rejects.toThrow(/valid attendance status/);

    await expect(
      correctMemberAttendance({
        sessionId: 'sess-1',
        memberId: 'usr-member-1',
        status: 'present',
        reason: '   '
      })
    ).rejects.toThrow(/clear reason/);
  });

  test('supports full session lifecycle, event deduplication, duplicate-safe recording, close guard, audited correction, and reopen', async () => {
    await signInAs('admin@faithconnect.church');

    // 1. Standalone session creation
    const standalone = await createAttendanceSession({
      branchId: 'branch-1',
      title: 'Sunday Morning Sanctuary Service',
      sessionDate: '2026-12-13',
      sessionType: 'service',
      notes: 'Main service roll'
    });
    expect(standalone.branch_id).toBe('branch-1');
    expect(standalone.status).toBe('open');
    expect(standalone.notes).toBe('Main service roll');

    // 2. Event-linked session creation + idempotent repeat
    const createdEvent = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Night of Worship',
      description: 'Branch prayer and worship evening',
      category: 'Worship Service',
      start_time: '2026-12-18T18:00:00.000Z',
      end_time: '2026-12-18T20:00:00.000Z',
      location: 'Main Sanctuary'
    });

    const linked1 = await createAttendanceSession({
      branchId: 'branch-1',
      eventId: createdEvent.id,
      title: createdEvent.title,
      sessionDate: '2026-12-18',
      sessionType: 'event'
    });
    const linked2 = await createAttendanceSession({
      branchId: 'branch-1',
      eventId: createdEvent.id,
      title: createdEvent.title,
      sessionDate: '2026-12-18',
      sessionType: 'event'
    });
    expect(linked2.id).toBe(linked1.id);
    expect(linked1.event_id).toBe(createdEvent.id);

    // 3. Record member attendance across statuses & verify identical duplicate idempotency
    const r1 = await recordMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-member-1',
      status: 'present',
      notes: 'Front pew'
    });
    expect(r1.attendance_status).toBe('present');
    expect(r1.check_in_time).toBeTruthy();

    // Exact duplicate record call must not emit a duplicate audit log
    await recordMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-member-1',
      status: 'present',
      notes: 'Front pew'
    });
    const auditBeforeUpdate = await getAttendanceAuditHistory({ sessionId: standalone.id });
    const recordLogsBeforeUpdate = auditBeforeUpdate.filter(
      entry => entry.action === 'attendance.recorded' || entry.action === 'attendance.updated'
    );
    expect(recordLogsBeforeUpdate).toHaveLength(1);

    // Updating status to late -> excused -> absent works cleanly
    const rLate = await recordMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-member-1',
      status: 'late'
    });
    expect(rLate.attendance_status).toBe('late');

    const rExcused = await recordMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-member-1',
      status: 'excused'
    });
    expect(rExcused.attendance_status).toBe('excused');
    expect(rExcused.check_in_time).toBeNull();

    // 4. Close session blocks quick recording, while audited correction works with required reason
    const closed = await closeAttendanceSession(standalone.id, 'Service concluded');
    expect(closed.status).toBe('closed');
    expect(closed.closed_by_profile_id).toBe('usr-admin-1');

    await expect(
      recordMemberAttendance({
        sessionId: standalone.id,
        memberId: 'usr-member-1',
        status: 'absent'
      })
    ).rejects.toThrow(/closed/i);

    const corrected = await correctMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-member-1',
      status: 'present',
      reason: 'Confirmed signed usher sheet after service'
    });
    expect(corrected.attendance_status).toBe('present');
    expect(corrected.correction_reason).toBe('Confirmed signed usher sheet after service');

    // No-op correction rejected
    await expect(
      correctMemberAttendance({
        sessionId: standalone.id,
        memberId: 'usr-member-1',
        status: 'present',
        reason: 'Confirmed signed usher sheet after service'
      })
    ).rejects.toThrow(/different status or reason/i);

    // 5. Reopen restores ability to record normally
    const reopened = await reopenAttendanceSession(standalone.id, 'Adding late check-ins');
    expect(reopened.status).toBe('open');
    expect(reopened.closed_at).toBeNull();

    const rAbsent = await recordMemberAttendance({
      sessionId: standalone.id,
      memberId: 'usr-pastor-1',
      status: 'absent'
    });
    expect(rAbsent.attendance_status).toBe('absent');

    const loadedRecords = await getAttendanceRecords(standalone.id);
    expect(loadedRecords).toHaveLength(2);

    const loadedSessions = await getAttendanceSessions('branch-1');
    expect(loadedSessions.some(item => item.id === standalone.id)).toBe(true);

    const finalAudit = await getAttendanceAuditHistory({ sessionId: standalone.id });
    expect(finalAudit.some(entry => entry.action === 'attendance.session_created')).toBe(true);
    expect(finalAudit.some(entry => entry.action === 'attendance.session_closed')).toBe(true);
    expect(finalAudit.some(entry => entry.action === 'attendance.corrected')).toBe(true);
    expect(finalAudit.some(entry => entry.action === 'attendance.session_reopened')).toBe(true);
  });

  test('enforces branch/member eligibility and denies unprivileged audit reads', async () => {
    await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-pastor-1');
    await supabase.from('profile_role_assignments').insert({
      id: 'pastor-branch-1-only',
      profile_id: 'usr-pastor-1',
      role_id: 'mock-role-pastor',
      scope_type: 'branch',
      branch_id: 'branch-1',
      district_id: null,
      assigned_at: '2026-01-01T00:00:00.000Z',
      expires_at: null,
      is_active: true
    });

    await signInAs('pastor@faithconnect.church'); // branch-1 pastor only

    // Cannot create session in branch-2
    await expect(
      createAttendanceSession({
        branchId: 'branch-2',
        title: 'Unauthorized Branch 2 Session'
      })
    ).rejects.toThrow(/do not have permission/i);

    const sessionB1 = await createAttendanceSession({
      branchId: 'branch-1',
      title: 'Branch 1 Prayer Gathering',
      sessionType: 'prayer'
    });

    // Cannot record member belonging to branch-2 (usr-leader-1 is branch-2) inside branch-1 session
    await expect(
      recordMemberAttendance({
        sessionId: sessionB1.id,
        memberId: 'usr-leader-1',
        status: 'present'
      })
    ).rejects.toThrow(/not active in this attendance branch/i);

    // Branch-1 pastor cannot read branch-2 attendance audit history
    await expect(getAttendanceAuditHistory({ branchId: 'branch-2' })).rejects.toThrow(/do not have permission/i);

    // Regular congregation member cannot write attendance or read attendance audit logs
    await signInAs('member@faithconnect.church');
    await expect(
      recordMemberAttendance({
        sessionId: sessionB1.id,
        memberId: 'usr-member-1',
        status: 'present'
      })
    ).rejects.toThrow(/do not have permission/i);

    await expect(getAttendanceAuditHistory({ sessionId: sessionB1.id })).rejects.toThrow(/do not have permission/i);
  });
});
