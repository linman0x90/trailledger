/** Site admin tools (the admin_* functions in the database refuse anyone else). */
import { listPhotoFiles } from './account-deletion';
import { PHOTO_BUCKET } from './config';
import { supabase } from './supabase';

export type SiteRole = 'member' | 'moderator' | 'admin';

export const ROLE_LABEL: Record<SiteRole, string> = { member: 'Member', moderator: 'Moderator', admin: 'Admin' };
export const ROLE_HINT: Record<SiteRole, string> = {
  member: 'Records and shares trails, joins groups.',
  moderator: 'Also edits or deletes anyone’s trails, reports, photos and work entries.',
  admin: 'Also uses this screen: people, roles, every group, trail and photo.',
};

export type AdminUser = {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  role: SiteRole;
  created_at: string;
  last_sign_in_at: string | null;
  trail_count: number;
  photo_count: number;
  group_count: number;
};

export type AdminTrail = {
  id: string;
  name: string;
  status: 'open' | 'caution' | 'closed';
  is_public: boolean;
  distance_m: number | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  group_names: string[];
  photo_count: number;
  cover_path: string | null;
  /** The admin can open its page (theirs, one of their groups, or public). */
  viewer_can_open: boolean;
};

export type AdminPhoto = {
  id: string;
  storage_path: string;
  caption: string | null;
  trail_id: string | null;
  trail_name: string | null;
  is_cover: boolean;
  attached_to: 'report' | 'trail work' | 'recording' | 'photo';
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
};

export const ADMIN_PHOTO_PAGE = 60;

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Deletes photo files. Best effort: the rows are already gone, so a leftover file is only wasted space. */
async function removeFiles(paths: string[]) {
  for (let i = 0; i < paths.length; i += 1000) {
    await supabase.storage
      .from(PHOTO_BUCKET)
      .remove(paths.slice(i, i + 1000))
      .catch(() => undefined);
  }
}

export const fetchAdminUsers = () => rpc<AdminUser[]>('admin_users');

export const setUserRole = (userId: string, role: SiteRole) =>
  rpc<void>('admin_set_role', { target: userId, new_role: role });

/**
 * Deletes someone's account like they would themselves (see delete_my_account).
 * Their photo files go first: the folder can't be found once they're gone.
 */
export async function deleteUser(userId: string, keepSharedTrails: boolean) {
  const files = await listPhotoFiles(userId);
  await rpc<void>('admin_delete_user', { target: userId, keep_shared_trails: keepSharedTrails });
  await removeFiles(files);
}

export const fetchAdminTrails = () => rpc<AdminTrail[]>('admin_trails');

export const setTrailPublicAsAdmin = (trailId: string, makePublic: boolean) =>
  rpc<void>('admin_set_trail_public', { trail_id: trailId, make_public: makePublic });

/** Deletes a trail with its reports, photos and work log. */
export async function deleteTrailAsAdmin(trailId: string) {
  const paths = await rpc<string[]>('admin_delete_trail', { trail_id: trailId });
  await removeFiles(paths ?? []);
}

export const fetchAdminPhotos = (before?: string) =>
  rpc<AdminPhoto[]>('admin_photos', { before: before ?? null, max_rows: ADMIN_PHOTO_PAGE });

export async function deletePhotoAsAdmin(photoId: string) {
  const path = await rpc<string>('admin_delete_photo', { photo_id: photoId });
  await removeFiles([path]);
}
