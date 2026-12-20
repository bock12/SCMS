import type { ChurchResource } from './types';
import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export function isValidResourceUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function getChurchResources(includeUnpublished = false): Promise<ChurchResource[]> {
  const client = resolveDataClient(supabase);
  let query = client.from('church_resources').select('*').order('created_at', { ascending: false });
  if (!includeUnpublished) query = query.eq('status', 'published');
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as ChurchResource[];
}

export async function saveChurchResource(
  resource: Omit<ChurchResource, 'id' | 'created_at' | 'updated_at'> & { id?: string }
): Promise<ChurchResource> {
  const url = resource.resource_url.trim();
  if (!isValidResourceUrl(url)) {
    throw new Error('Resource URL must be a valid http:// or https:// address.');
  }

  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('save_church_resource', {
    p_resource_id: resource.id ?? null,
    p_branch_id: resource.branch_id ?? null,
    p_title: resource.title.trim(),
    p_description: (resource.description || '').trim(),
    p_category: (resource.category || 'General').trim() || 'General',
    p_resource_type: resource.resource_type,
    p_resource_url: url,
    p_visibility: resource.visibility,
    p_status: resource.status
  });

  if (error) throw new Error(error.message || 'The church resource could not be saved.');
  const saved = Array.isArray(data) ? data[0] : data;
  if (!saved) throw new Error('The church resource could not be saved.');
  return saved as ChurchResource;
}

export async function deleteChurchResource(resourceId: string): Promise<void> {
  const client = resolveDataClient(supabase);
  const { error } = await client.rpc('delete_church_resource', {
    p_resource_id: resourceId
  });
  if (error) throw new Error(error.message || 'The church resource could not be deleted.');
}
