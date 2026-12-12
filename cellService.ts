import type { CellGroup, CellMember, CellMemberRole, Profile } from './types';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled, supabaseAuthEnabled } from './supabaseIntegration';
import { mapCanonicalProfileToProfile } from './memberProfileMapper';
import { isMemberEligibleForRoster } from './ministryMemberService';

export const CELLS_UPDATED_EVENT = 'church_cells_updated';

export interface CellRosterEntry extends CellMember {
  member: Profile;
}

export interface MemberCellAffiliation {
  assignment_id: string;
  cell_id: string;
  cell_name: string;
  branch_id: string;
  meeting_day?: string | null;
  meeting_time?: string | null;
  location?: string | null;
  role: CellMemberRole;
  status: CellMember['status'];
  joined_at: string;
  is_leader: boolean;
}

export interface CellGroupWithStats extends CellGroup {
  member_count: number;
  assistant_leader_count: number;
}

export interface CreateCellInput {
  branch_id: string;
  name: string;
  description?: string | null;
  location?: string | null;
  meeting_day?: string | null;
  meeting_time?: string | null;
  leader_id?: string | null;
  status?: 'active' | 'inactive';
}

export interface UpdateCellInput {
  name: string;
  description?: string | null;
  location?: string | null;
  meeting_day?: string | null;
  meeting_time?: string | null;
  leader_id?: string | null;
  status?: 'active' | 'inactive';
}

function getCellReadClient(): any {
  return supabaseMemberIntegrationEnabled && supabaseAuthEnabled && supabaseDataClient
    ? supabaseDataClient
    : supabase;
}

function requireCellWriteClient(): any {
  if (!supabaseMemberIntegrationEnabled) return supabase;
  if (!supabaseAuthEnabled) {
    throw new Error('Cell management changes require a real Supabase Auth session.');
  }
  if (!supabaseDataClient) {
    throw new Error('Supabase is enabled but its URL or publishable key is missing.');
  }
  return supabaseDataClient;
}

function dispatchCellsUpdated(cellId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CELLS_UPDATED_EVENT, { detail: { cellId } }));
}

function normalizeCellRow(row: any): CellGroup {
  return {
    id: row.id,
    branch_id: row.branch_id,
    name: row.name,
    description: row.description ?? null,
    location: row.location ?? null,
    meeting_day: row.meeting_day ?? null,
    meeting_time: row.meeting_time ?? null,
    leader_id: row.leader_id ?? null,
    leader_name: row.leader_name ?? null,
    status: row.status || 'active',
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString()
  };
}

export function isMemberCompatibleWithCellBranch(
  member: Pick<Profile, 'branch_id'> | null | undefined,
  cell: Pick<CellGroup, 'branch_id'> | null | undefined
): boolean {
  if (!member || !cell?.branch_id) return false;
  return member.branch_id === cell.branch_id;
}

export async function getCellsList(options?: {
  branchId?: string | null;
  includeInactive?: boolean;
}): Promise<CellGroupWithStats[]> {
  const client = getCellReadClient();
  let cellQuery = client.from('cells').select('*').order('name', { ascending: true });
  if (options?.branchId) {
    cellQuery = cellQuery.eq('branch_id', options.branchId);
  }
  const memberQuery = client.from('cell_members').select('*');
  const profileQuery = client
    .from('profiles')
    .select('id,first_name,last_name,branch_id,membership_status,record_status');

  const [{ data: cellRows, error: cellErr }, { data: memberRows, error: memErr }, { data: profileRows, error: profErr }] =
    await Promise.all([cellQuery, memberQuery, profileQuery]);

  if (cellErr) throw cellErr;
  if (memErr) throw memErr;
  if (profErr) throw profErr;

  const leaderNameById = new Map<string, string>(
    (Array.isArray(profileRows) ? profileRows : []).map((p: any) => [
      p.id,
      `${p.first_name || ''} ${p.last_name || ''}`.trim()
    ])
  );

  const activeCountByCell = new Map<string, number>();
  const assistantCountByCell = new Map<string, number>();
  for (const row of (Array.isArray(memberRows) ? memberRows : []) as CellMember[]) {
    if (row.status !== 'active') continue;
    activeCountByCell.set(row.cell_id, (activeCountByCell.get(row.cell_id) || 0) + 1);
    if (row.role === 'assistant_leader') {
      assistantCountByCell.set(row.cell_id, (assistantCountByCell.get(row.cell_id) || 0) + 1);
    }
  }

  return (Array.isArray(cellRows) ? cellRows : [])
    .filter((row: any) => (options?.includeInactive ? true : (row.status || 'active') === 'active'))
    .map((row: any) => {
      const normalized = normalizeCellRow(row);
      const resolvedLeaderName = normalized.leader_id
        ? leaderNameById.get(normalized.leader_id) || normalized.leader_name || 'Assigned Leader'
        : null;
      return {
        ...normalized,
        leader_name: resolvedLeaderName,
        member_count: activeCountByCell.get(normalized.id) || 0,
        assistant_leader_count: assistantCountByCell.get(normalized.id) || 0
      };
    });
}

export async function getCellRoster(
  cellId: string,
  options?: { includeHistory?: boolean }
): Promise<CellRosterEntry[]> {
  if (!cellId) return [];
  const client = getCellReadClient();
  const [{ data: assignments, error: assignmentError }, { data: profiles, error: profileError }] = await Promise.all([
    client.from('cell_members').select('*').eq('cell_id', cellId).order('joined_at', { ascending: true }),
    client
      .from('profiles')
      .select('id,auth_user_id,branch_id,first_name,last_name,email,phone,gender,avatar_url,portal_access_status,membership_status,record_status,membership_date,created_at')
  ]);

  if (assignmentError) throw assignmentError;
  if (profileError) throw profileError;

  const memberById = new Map<string, Profile>(
    (Array.isArray(profiles) ? profiles : []).map((person: any) => {
      const normalized = 'portal_access_status' in person
        ? mapCanonicalProfileToProfile(person)
        : (person as Profile);
      return [normalized.id, normalized];
    })
  );

  return (Array.isArray(assignments) ? assignments : [])
    .filter((entry: CellMember) => (options?.includeHistory ? true : entry.status === 'active'))
    .map((entry: CellMember) => {
      const member = memberById.get(entry.member_id);
      return member ? { ...entry, member } : null;
    })
    .filter((entry): entry is CellRosterEntry => entry !== null);
}

export async function getMemberCellAffiliations(options?: {
  includeHistory?: boolean;
}): Promise<Record<string, MemberCellAffiliation[]>> {
  const client = getCellReadClient();
  const [{ data: cellRows, error: cellErr }, { data: memberRows, error: memErr }] = await Promise.all([
    client.from('cells').select('*'),
    client.from('cell_members').select('*').order('joined_at', { ascending: true })
  ]);

  if (cellErr) throw cellErr;
  if (memErr) throw memErr;

  const cellById = new Map<string, CellGroup>(
    (Array.isArray(cellRows) ? cellRows : [])
      .filter((row: any) => options?.includeHistory ? true : (row.status || 'active') !== 'archived')
      .map((row: any) => {
        const normalized = normalizeCellRow(row);
        return [normalized.id, normalized];
      })
  );

  const result: Record<string, MemberCellAffiliation[]> = {};
  for (const row of (Array.isArray(memberRows) ? memberRows : []) as CellMember[]) {
    if (!options?.includeHistory && row.status !== 'active') continue;
    const cell = cellById.get(row.cell_id);
    if (!cell) continue;
    const isLeader = cell.leader_id === row.member_id || row.role === 'leader';
    const entry: MemberCellAffiliation = {
      assignment_id: row.id,
      cell_id: cell.id,
      cell_name: cell.name,
      branch_id: cell.branch_id,
      meeting_day: cell.meeting_day,
      meeting_time: cell.meeting_time,
      location: cell.location,
      role: row.role,
      status: row.status,
      joined_at: row.joined_at,
      is_leader: isLeader
    };
    result[row.member_id] = [...(result[row.member_id] || []), entry];
  }

  return result;
}

export async function createCellGroup(input: CreateCellInput): Promise<CellGroup> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell', {
    p_action: 'create',
    p_branch_id: input.branch_id,
    p_name: input.name.trim(),
    p_description: input.description?.trim() || null,
    p_location: input.location?.trim() || null,
    p_meeting_day: input.meeting_day?.trim() || null,
    p_meeting_time: input.meeting_time?.trim() || null,
    p_leader_id: input.leader_id || null,
    p_status: input.status || 'active'
  });
  if (error) throw error;
  if (!data) throw new Error('The cell group could not be created.');
  const created = normalizeCellRow(data);
  dispatchCellsUpdated(created.id);
  return created;
}

export async function updateCellGroup(cellId: string, input: UpdateCellInput): Promise<CellGroup> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell', {
    p_action: 'update',
    p_cell_id: cellId,
    p_name: input.name.trim(),
    p_description: input.description === undefined ? null : (input.description?.trim() || ''),
    p_location: input.location === undefined ? null : (input.location?.trim() || ''),
    p_meeting_day: input.meeting_day === undefined ? null : (input.meeting_day?.trim() || ''),
    p_meeting_time: input.meeting_time === undefined ? null : (input.meeting_time?.trim() || ''),
    p_leader_id: input.leader_id ?? null,
    p_status: input.status || null
  });
  if (error) throw error;
  if (!data) throw new Error('The cell group could not be updated.');
  const updated = normalizeCellRow(data);
  dispatchCellsUpdated(updated.id);
  return updated;
}

export async function archiveCellGroup(cellId: string): Promise<CellGroup> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell', {
    p_action: 'archive',
    p_cell_id: cellId
  });
  if (error) throw error;
  if (!data) throw new Error('The cell group could not be archived.');
  const archived = normalizeCellRow(data);
  dispatchCellsUpdated(archived.id);
  return archived;
}

export async function reactivateCellGroup(cellId: string): Promise<CellGroup> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell', {
    p_action: 'reactivate',
    p_cell_id: cellId
  });
  if (error) throw error;
  if (!data) throw new Error('The cell group could not be reactivated.');
  const reactivated = normalizeCellRow(data);
  dispatchCellsUpdated(reactivated.id);
  return reactivated;
}

export async function assignCellMember(input: {
  cell_id: string;
  member_id: string;
  role?: CellMemberRole;
}): Promise<CellMember> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell_member', {
    p_action: 'assign',
    p_cell_id: input.cell_id,
    p_member_id: input.member_id,
    p_role: input.role || 'member',
    p_status: 'active'
  });
  if (error) throw error;
  if (!data) throw new Error('The member could not be assigned to the cell.');
  dispatchCellsUpdated(input.cell_id);
  return data as CellMember;
}

export async function updateCellMember(input: {
  cell_id: string;
  member_id: string;
  role?: CellMemberRole;
  status?: 'active' | 'inactive';
}): Promise<CellMember> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell_member', {
    p_action: 'update',
    p_cell_id: input.cell_id,
    p_member_id: input.member_id,
    p_role: input.role || 'member',
    p_status: input.status || 'active'
  });
  if (error) throw error;
  if (!data) throw new Error('The cell membership could not be updated.');
  dispatchCellsUpdated(input.cell_id);
  return data as CellMember;
}

export async function deactivateCellMember(input: {
  cell_id: string;
  member_id: string;
}): Promise<CellMember> {
  const client = requireCellWriteClient();
  const { data, error } = await client.rpc('manage_cell_member', {
    p_action: 'deactivate',
    p_cell_id: input.cell_id,
    p_member_id: input.member_id
  });
  if (error) throw error;
  if (!data) throw new Error('The cell membership could not be deactivated.');
  dispatchCellsUpdated(input.cell_id);
  return data as CellMember;
}

export { isMemberEligibleForRoster };
