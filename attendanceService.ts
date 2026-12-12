import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type AttendanceSessionType =
  | 'service'
  | 'event'
  | 'midweek'
  | 'prayer'
  | 'cell'
  | 'ministry'
  | 'outreach'
  | 'conference'
  | 'other';

export interface AttendanceSession {
  id: string;
  branch_id: string;
  event_id?: string | null;
  title: string;
  session_date: string;
  session_type: AttendanceSessionType | string;
  status?: 'open' | 'closed';
  notes?: string | null;
  closed_at?: string | null;
  closed_by_profile_id?: string | null;
  created_by_profile_id?: string | null;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  member_id: string;
  attendance_status: AttendanceStatus;
  check_in_time?: string | null;
  recorded_by_profile_id?: string | null;
  notes?: string | null;
  correction_reason?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface AttendanceAuditEntry {
  id: string;
  actor_profile_id?: string | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  branch_id?: string | null;
  details: Record<string, any>;
  created_at: string;
}

const VALID_ATTENDANCE_STATUSES: ReadonlyArray<AttendanceStatus> = ['present', 'absent', 'late', 'excused'];

function dispatchAttendanceUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('church_attendance_updated'));
  }
}

export async function getAttendanceSessions(branchId?: string): Promise<AttendanceSession[]> {
  const client: any = resolveDataClient(supabase);
  let query = client
    .from('attendance_sessions')
    .select('*')
    .order('session_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (branchId) query = query.eq('branch_id', branchId);
  const { data, error } = await query;
  if (error) throw error;
  return Array.isArray(data) ? (data as AttendanceSession[]) : [];
}

export async function getAttendanceRecords(sessionId: string): Promise<AttendanceRecord[]> {
  if (!sessionId.trim()) return [];
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client
    .from('attendance_records')
    .select('*')
    .eq('session_id', sessionId);
  if (error) throw error;
  return Array.isArray(data) ? (data as AttendanceRecord[]) : [];
}

export async function getAttendanceAuditHistory(options?: {
  branchId?: string;
  sessionId?: string;
  limit?: number;
}): Promise<AttendanceAuditEntry[]> {
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client.rpc('get_attendance_audit_history', {
    p_branch_id: options?.branchId || null,
    p_session_id: options?.sessionId || null,
    p_limit: options?.limit ?? 50
  });
  if (error) throw error;
  return Array.isArray(data) ? (data as AttendanceAuditEntry[]) : [];
}

export async function createAttendanceSession(input: {
  branchId: string;
  title: string;
  sessionDate?: string;
  sessionType?: AttendanceSessionType | string;
  eventId?: string | null;
  notes?: string | null;
}): Promise<AttendanceSession> {
  const title = String(input.title || '').trim();
  const notes = input.notes ? String(input.notes).trim() : null;
  if (!input.branchId) {
    throw new Error('Select a branch before creating an attendance session.');
  }
  if (!input.eventId && !title) {
    throw new Error('Enter a title for the attendance session.');
  }
  if (title.length > 160) {
    throw new Error('Attendance session title cannot exceed 160 characters.');
  }
  if (notes && notes.length > 500) {
    throw new Error('Session notes cannot exceed 500 characters.');
  }

  const client: any = resolveDataClient(supabase);
  if (input.eventId) {
    const { data, error } = await client.rpc('create_event_attendance_session', {
      p_branch_id: input.branchId,
      p_event_id: input.eventId,
      p_title: title || null,
      p_session_date: input.sessionDate || null,
      p_session_type: input.sessionType || 'event',
      p_notes: notes
    });
    if (error) throw error;
    if (!data) throw new Error('The event attendance session was not created.');
    dispatchAttendanceUpdated();
    return data as AttendanceSession;
  }

  const { data, error } = await client.rpc('manage_attendance', {
    p_action: 'create_session',
    p_branch_id: input.branchId,
    p_title: title,
    p_session_date: input.sessionDate || null,
    p_session_type: input.sessionType || 'service',
    p_notes: notes
  });
  if (error) throw error;
  if (!data) throw new Error('The attendance session was not created.');
  dispatchAttendanceUpdated();
  return data as AttendanceSession;
}

export async function recordMemberAttendance(input: {
  sessionId: string;
  memberId: string;
  status: AttendanceStatus;
  notes?: string;
}): Promise<AttendanceRecord> {
  if (!input.sessionId || !input.memberId) {
    throw new Error('An attendance session and church member are required.');
  }
  if (!VALID_ATTENDANCE_STATUSES.includes(input.status)) {
    throw new Error('Select a valid attendance status.');
  }
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client.rpc('manage_attendance', {
    p_action: 'record',
    p_session_id: input.sessionId,
    p_member_id: input.memberId,
    p_attendance_status: input.status,
    p_notes: input.notes ? String(input.notes).trim() || null : null
  });
  if (error) throw error;
  if (!data) throw new Error('The attendance record was not saved.');
  dispatchAttendanceUpdated();
  return data as AttendanceRecord;
}

export async function correctMemberAttendance(input: {
  sessionId: string;
  memberId: string;
  status: AttendanceStatus;
  reason: string;
}): Promise<AttendanceRecord> {
  if (!input.sessionId || !input.memberId) {
    throw new Error('An attendance session and church member are required.');
  }
  if (!VALID_ATTENDANCE_STATUSES.includes(input.status)) {
    throw new Error('Select a valid attendance status.');
  }
  const reason = String(input.reason || '').trim();
  if (!reason) {
    throw new Error('Provide a clear reason when correcting an attendance record.');
  }
  if (reason.length > 500) {
    throw new Error('Correction reason cannot exceed 500 characters.');
  }
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client.rpc('manage_attendance', {
    p_action: 'correct',
    p_session_id: input.sessionId,
    p_member_id: input.memberId,
    p_attendance_status: input.status,
    p_notes: reason
  });
  if (error) throw error;
  if (!data) throw new Error('The attendance correction was not saved.');
  dispatchAttendanceUpdated();
  return data as AttendanceRecord;
}

export async function closeAttendanceSession(sessionId: string, notes?: string): Promise<AttendanceSession> {
  if (!sessionId) throw new Error('Select an attendance session to close.');
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client.rpc('manage_attendance', {
    p_action: 'close_session',
    p_session_id: sessionId,
    p_notes: notes ? String(notes).trim() || null : null
  });
  if (error) throw error;
  if (!data) throw new Error('The attendance session could not be closed.');
  dispatchAttendanceUpdated();
  return data as AttendanceSession;
}

export async function reopenAttendanceSession(sessionId: string, notes?: string): Promise<AttendanceSession> {
  if (!sessionId) throw new Error('Select an attendance session to reopen.');
  const client: any = resolveDataClient(supabase);
  const { data, error } = await client.rpc('manage_attendance', {
    p_action: 'reopen_session',
    p_session_id: sessionId,
    p_notes: notes ? String(notes).trim() || null : null
  });
  if (error) throw error;
  if (!data) throw new Error('The attendance session could not be reopened.');
  dispatchAttendanceUpdated();
  return data as AttendanceSession;
}
