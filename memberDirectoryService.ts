import type { Profile } from './types';
import { getMembers } from './memberService';

export interface DirectoryMember extends Profile {
  has_login_credentials: boolean;
}

/**
 * Legacy compatibility wrapper over canonical `getMembers()`.
 * Portal access is indicated strictly by a linked `auth_user_id`.
 */
export async function getDirectoryMembers(): Promise<DirectoryMember[]> {
  const members = await getMembers();
  return members.map(profile => ({
    ...profile,
    has_login_credentials: Boolean(profile.auth_user_id)
  }));
}

