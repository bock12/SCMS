import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type { Ministry } from './types';

function getPublicMinistryReadClient(): any {
  if (supabaseMemberIntegrationEnabled && supabaseDataClient) {
    return supabaseDataClient;
  }
  return supabase;
}

function normalizePublicMinistryRow(row: any): Ministry {
  return {
    id: String(row?.id || ''),
    branch_id: row?.branch_id ? String(row.branch_id) : null,
    name: String(row?.name || ''),
    description: String(row?.description || ''),
    category: String(row?.category || ''),
    meeting_time: String(row?.meeting_time || ''),
    leader_name: String(row?.leader_name || 'TBD'),
    member_count: Math.max(0, Number(row?.member_count || 0)),
    entity_type: row?.entity_type,
    type: row?.type,
    status: 'active',
    roles_and_responsibilities: Array.isArray(row?.roles_and_responsibilities)
      ? row.roles_and_responsibilities.filter((item: unknown): item is string => typeof item === 'string').slice(0, 20)
      : []
  };
}

export const listPublicWebsiteMinistries = async (clientOverride?: any): Promise<Ministry[]> => {
  try {
    const client = clientOverride || getPublicMinistryReadClient();
    const { data, error } = await client.rpc('get_public_website_ministries');
    if (!error && Array.isArray(data)) {
      return data.map(normalizePublicMinistryRow).filter(row => Boolean(row.id && row.name));
    }
    return [];
  } catch {
    return [];
  }
};
