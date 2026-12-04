import { PHOTO_BUCKET } from './config';
import { kv } from './kv';
import { trackStore } from './recording/store';
import { supabase } from './supabase';

const LIST_PAGE = 1000;

/** Every photo file a person uploaded. They all live in a folder named after them. */
export async function listPhotoFiles(userId: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).list(userId, { limit: LIST_PAGE, offset });
    if (error) throw error;
    paths.push(...data.filter((f) => f.id).map((f) => `${userId}/${f.name}`));
    if (data.length < LIST_PAGE) return paths;
  }
}

/**
 * Deletes the signed-in person's account (see delete_my_account in the
 * database). With keepSharedTrails, trails shared with a group and their
 * trail-work entries stay for the groups, without their name.
 *
 * Photo files go first: once the account is gone, nobody can delete them.
 * Trails recorded on this device stay on this device.
 */
export async function deleteMyAccount(userId: string, keepSharedTrails: boolean) {
  const files = await listPhotoFiles(userId);
  for (let i = 0; i < files.length; i += LIST_PAGE) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(files.slice(i, i + LIST_PAGE));
    if (error) throw error;
  }

  const { error } = await supabase.rpc('delete_my_account', { keep_shared_trails: keepSharedTrails });
  if (error) throw error;

  // The server has already ended the session; this clears it from the device.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);

  // Copies kept for this account on the device.
  await Promise.all([
    kv.remove(`trailledger.sharedLines.${userId}`),
    kv.remove(`trailledger.activitySeen.${userId}`),
  ]).catch(() => undefined);

  // Device trails that were shared now belong to no account: show them as on-this-device-only.
  const local = await trackStore.listLocalTrails();
  for (const summary of local.filter((t) => t.syncStatus === 'synced')) {
    const trail = await trackStore.getLocalTrail(summary.id);
    if (trail) await trackStore.saveLocalTrail({ ...trail, syncStatus: 'pending', remoteId: null });
  }
}
