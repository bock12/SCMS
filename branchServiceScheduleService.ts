import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import type { BranchServiceSchedule } from './types';

export type BranchServiceScheduleInput = {
  id?: string | null;
  branch_id: string;
  title: string;
  service_type: BranchServiceSchedule['service_type'];
  day_of_week: number;
  start_time: string;
  end_time?: string | null;
  timezone?: string;
  description?: string | null;
  is_public?: boolean;
};

export async function getBranchServiceSchedules(branchId: string): Promise<BranchServiceSchedule[]> {
  const client = resolveMemberDataClient(supabase);
  const result = await client.from('branch_service_schedules').select('*')
    .eq('branch_id', branchId).order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
  if (result.error) throw new Error(result.error.message || 'Unable to load branch service schedules.');
  return (result.data || []) as BranchServiceSchedule[];
}

export async function saveBranchServiceSchedule(input: BranchServiceScheduleInput): Promise<BranchServiceSchedule> {
  if (!input.branch_id || !input.title.trim()) throw new Error('Select a branch and enter a schedule title.');
  if (!Number.isInteger(input.day_of_week) || input.day_of_week < 0 || input.day_of_week > 6) {
    throw new Error('Select a valid day of the week.');
  }
  if (input.end_time && input.end_time <= input.start_time) throw new Error('End time must be later than start time.');
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('save_branch_service_schedule', {
    p_schedule_id: input.id || null,
    p_branch_id: input.branch_id,
    p_title: input.title,
    p_service_type: input.service_type,
    p_day_of_week: input.day_of_week,
    p_start_time: input.start_time,
    p_end_time: input.end_time || null,
    p_timezone: input.timezone || 'Africa/Freetown',
    p_description: input.description || null,
    p_is_public: Boolean(input.is_public)
  });
  if (result.error || !result.data) throw new Error(result.error?.message || 'Unable to save branch service schedule.');
  return result.data as BranchServiceSchedule;
}

export async function deactivateBranchServiceSchedule(scheduleId: string): Promise<boolean> {
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('deactivate_branch_service_schedule', { p_schedule_id: scheduleId });
  if (result.error) throw new Error(result.error.message || 'Unable to deactivate branch service schedule.');
  return Boolean(result.data);
}
