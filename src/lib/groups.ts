import { SITE_URL } from './config';
import { supabase } from './supabase';

/** One row of the group_overview view. */
export type Group = {
  id: string;
  name: string;
  description: string | null;
  /** Null once its creator has deleted their account. */
  created_by: string | null;
  created_at: string;
  /** Approved members. */
  member_count: number;
  /** The viewer's membership, if any. */
  viewer_role: 'owner' | 'member' | null;
  viewer_status: 'pending' | 'approved' | null;
  /** Join requests waiting (owners only; 0 for everyone else). */
  pending_count: number;
  /** Trails shared with the group (members only; 0 for everyone else). */
  trail_count: number;
};

export type GroupMember = {
  user_id: string;
  role: 'owner' | 'member';
  status: 'pending' | 'approved';
  requested_at: string;
  profile: { display_name: string; avatar_url: string | null } | null;
};

export const isMember = (g: Pick<Group, 'viewer_status'>) => g.viewer_status === 'approved';
export const isOwner = (g: Pick<Group, 'viewer_status' | 'viewer_role'>) => isMember(g) && g.viewer_role === 'owner';

/** Every group (anyone signed in can see the list and ask to join). */
export async function fetchGroups(): Promise<Group[]> {
  const { data, error } = await supabase.from('group_overview').select('*').order('name');
  if (error) throw error;
  return data as Group[];
}

/** Groups the viewer is an approved member of, for sharing pickers. */
export async function fetchMyGroups(): Promise<Group[]> {
  const { data, error } = await supabase
    .from('group_overview')
    .select('*')
    .eq('viewer_status', 'approved')
    .order('name');
  if (error) throw error;
  return data as Group[];
}

export async function fetchGroup(id: string): Promise<Group | null> {
  const { data, error } = await supabase.from('group_overview').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Group | null;
}

export async function createGroup(name: string, description: string): Promise<string> {
  const { data, error } = await supabase
    .from('groups')
    .insert({ name: name.trim(), description: description.trim() || null })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function updateGroup(id: string, changes: { name: string; description: string }) {
  const { error } = await supabase
    .from('groups')
    .update({ name: changes.name.trim(), description: changes.description.trim() || null })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteGroup(id: string) {
  const { error } = await supabase.from('groups').delete().eq('id', id);
  if (error) throw error;
}

/** Sends a join request for the group's owners to approve. */
export async function requestToJoin(groupId: string) {
  const { error } = await supabase.from('group_members').insert({ group_id: groupId });
  if (error && error.code !== '23505') throw error;
}

/** Members and (for owners) pending requests, owners first. */
export async function fetchMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('user_id, role, status, requested_at, profile:profiles!group_members_user_id_fkey(display_name, avatar_url)')
    .eq('group_id', groupId)
    .order('requested_at');
  if (error) throw error;
  const rank = (m: GroupMember) => (m.role === 'owner' ? 0 : 1);
  return (data as unknown as GroupMember[]).sort((a, b) => rank(a) - rank(b));
}

export async function approveMember(groupId: string, userId: string) {
  const { error } = await supabase
    .from('group_members')
    .update({ status: 'approved' })
    .match({ group_id: groupId, user_id: userId });
  if (error) throw error;
}

export async function setMemberRole(groupId: string, userId: string, role: 'owner' | 'member') {
  const { error } = await supabase.from('group_members').update({ role }).match({ group_id: groupId, user_id: userId });
  if (error) throw error;
}

/** Declines a request, removes a member, or (for yourself) leaves the group or cancels a request. */
export async function removeMember(groupId: string, userId: string) {
  const { error } = await supabase.from('group_members').delete().match({ group_id: groupId, user_id: userId });
  if (error) throw error;
}

/** Adds and removes groups so the trail is shared with exactly `groupIds`. */
export async function setTrailGroups(trailId: string, groupIds: string[], currentIds: string[]) {
  const add = groupIds.filter((id) => !currentIds.includes(id));
  const remove = currentIds.filter((id) => !groupIds.includes(id));
  if (add.length) {
    const { error } = await supabase
      .from('trail_groups')
      .upsert(
        add.map((group_id) => ({ trail_id: trailId, group_id })),
        { onConflict: 'trail_id,group_id', ignoreDuplicates: true },
      );
    if (error) throw error;
  }
  if (remove.length) {
    const { error } = await supabase.from('trail_groups').delete().eq('trail_id', trailId).in('group_id', remove);
    if (error) throw error;
  }
}

/** Link to a group's page, for inviting neighbors. They sign in and ask to join. */
export function groupLink(id: string) {
  return `${SITE_URL}/groups/${id}`;
}
