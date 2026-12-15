import { normalizeChurchBranch } from './branchManagementService';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type { ChurchBranch, District } from './types';

function getPublicLocationsReadClient(): any {
  if (supabaseMemberIntegrationEnabled && supabaseDataClient) {
    return supabaseDataClient;
  }
  return supabase;
}

function normalizePublicDistrictRow(row: any): District {
  return {
    id: String(row?.id || ''),
    name: String(row?.name || ''),
    region: typeof row?.region === 'string' ? row.region : '',
    country: typeof row?.country === 'string' ? row.country : '',
    description: typeof row?.description === 'string' ? row.description : '',
    status: 'active'
  };
}

function normalizePublicBranchRow(row: any): ChurchBranch {
  const normalized = normalizeChurchBranch({
    id: String(row?.id || ''),
    district_id: row?.district_id ? String(row.district_id) : null,
    name: String(row?.name || ''),
    address: typeof row?.address === 'string' ? row.address : '',
    city: typeof row?.city === 'string' ? row.city : '',
    state_or_region: typeof row?.state_or_region === 'string' ? row.state_or_region : '',
    country: typeof row?.country === 'string' ? row.country : '',
    phone: typeof row?.phone === 'string' ? row.phone : null,
    email: typeof row?.email === 'string' ? row.email : null,
    description: typeof row?.description === 'string' ? row.description : null,
    image_url: typeof row?.image_url === 'string' ? row.image_url : null,
    gallery_images: Array.isArray(row?.gallery_images) ? row.gallery_images : [],
    pastor_name: typeof row?.pastor_name === 'string' ? row.pastor_name : null,
    pastor_title: typeof row?.pastor_title === 'string' ? row.pastor_title : null,
    pastor_bio: typeof row?.pastor_bio === 'string' ? row.pastor_bio : null,
    pastor_photo_url: typeof row?.pastor_photo_url === 'string' ? row.pastor_photo_url : null,
    pastor_phone: typeof row?.pastor_phone === 'string' ? row.pastor_phone : null,
    pastor_email: typeof row?.pastor_email === 'string' ? row.pastor_email : null,
    latitude: row?.latitude ?? null,
    longitude: row?.longitude ?? null,
    is_main_branch: Boolean(row?.is_main_branch),
    status: 'active'
  });
  return {
    ...normalized,
    status: 'active'
  };
}

export const listPublicWebsiteDistricts = async (clientOverride?: any): Promise<District[]> => {
  try {
    const client = clientOverride || getPublicLocationsReadClient();
    const { data, error } = await client.rpc('get_public_website_districts');
    if (!error && Array.isArray(data)) {
      return data.map(normalizePublicDistrictRow).filter(row => Boolean(row.id && row.name));
    }
    return [];
  } catch {
    return [];
  }
};

export const listPublicWebsiteBranches = async (clientOverride?: any): Promise<ChurchBranch[]> => {
  try {
    const client = clientOverride || getPublicLocationsReadClient();
    const { data, error } = await client.rpc('get_public_website_branches');
    if (!error && Array.isArray(data)) {
      return data.map(normalizePublicBranchRow).filter(row => Boolean(row.id && row.name));
    }
    return [];
  } catch {
    return [];
  }
};
