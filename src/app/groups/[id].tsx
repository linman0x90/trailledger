import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { fetchGroupTrails, TRAIL_STATUS_LABEL } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { formatDistance, formatElevation } from '@/lib/geo';
import {
  approveMember,
  deleteGroup,
  fetchGroup,
  fetchMembers,
  groupLink,
  isMember,
  isOwner,
  removeMember,
  requestToJoin,
  setMemberRole,
  updateGroup,
  type GroupMember,
} from '@/lib/groups';
import { shareLink } from '@/lib/share-link';
import { timeAgo } from '@/lib/time';
import { useLoader } from '@/lib/use-loader';
import { errorMessage } from '@/lib/error-message';

/** One group: join requests (owners), members, its trails, and invite link. Invite links open here. */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { ready, userId, isAdmin } = useAuth();

  const loadGroup = useCallback(() => (userId ? fetchGroup(id) : Promise.resolve(null)), [id, userId]);
  const groupQuery = useLoader(loadGroup);
  const loadMembers = useCallback(
    (): Promise<GroupMember[]> => (userId ? fetchMembers(id) : Promise.resolve([])),
    [id, userId],
  );
  const membersQuery = useLoader(loadMembers);
  const loadTrails = useCallback(() => (userId ? fetchGroupTrails(id) : Promise.resolve([])), [id, userId]);
  const trailsQuery = useLoader(loadTrails);

  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ name: string; description: string } | null>(null);

  const group = groupQuery.data;

  if (!ready || (userId && group === undefined && !groupQuery.error)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!userId) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Group' }} />
        <Text style={styles.text}>You’ve been invited to a TrailLedger group. Sign in, then ask to join.</Text>
        <Pressable style={[styles.button, styles.primary]} onPress={() => router.push('/account')}>
          <Text style={styles.primaryText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }
  if (!group) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Group' }} />
        <Text style={styles.text}>{groupQuery.error ?? 'This group no longer exists.'}</Text>
      </View>
    );
  }

  const member = isMember(group);
  // Site admins can run any group as if they owned it.
  const owner = isOwner(group) || isAdmin;
  const members = membersQuery.data ?? [];
  const requests = members.filter((m) => m.status === 'pending');
  const approved = members.filter((m) => m.status === 'approved');
  const now = membersQuery.loadedAt;

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setMessage(null);
    try {
      await action();
      await Promise.all([groupQuery.reload(), membersQuery.reload(), trailsQuery.reload()]);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const leave = async () => {
    const ok = await confirm(
      `Leave ${group.name}?`,
      'You’ll stop seeing its trails, and trails you shared with it will be taken out of the group.',
      'Leave',
    );
    if (ok) await run('leave', () => removeMember(group.id, userId));
  };

  const remove = async (m: GroupMember) => {
    const who = m.profile?.display_name ?? 'this neighbor';
    const ok = await confirm(
      `Remove ${who}?`,
      'They’ll stop seeing the group’s trails, and trails they shared with it will be taken out.',
      'Remove',
    );
    if (ok) await run(m.user_id, () => removeMember(group.id, m.user_id));
  };

  const destroy = async () => {
    const ok = await confirm(
      `Delete ${group.name}?`,
      'The group and its member list are deleted. Trails stay with the people who shared them.',
      'Delete',
    );
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteGroup(group.id);
      router.replace('/groups');
    } catch (e) {
      setMessage(errorMessage(e));
      setBusy(null);
    }
  };

  const saveEdit = () => editing && run('edit', () => updateGroup(group.id, editing).then(() => setEditing(null)));

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: group.name }} />

      <View style={styles.card}>
        {editing ? (
          <>
            <TextInput
              value={editing.name}
              onChangeText={(name) => setEditing({ ...editing, name })}
              style={styles.input}
              maxLength={80}
            />
            <TextInput
              value={editing.description}
              onChangeText={(description) => setEditing({ ...editing, description })}
              placeholder="Who it's for (optional)"
              placeholderTextColor="#9b968b"
              style={[styles.input, styles.multiline]}
              multiline
              maxLength={1000}
            />
            <View style={styles.row}>
              <Pressable style={[styles.button, styles.secondary, styles.flex]} onPress={() => setEditing(null)}>
                <Text style={styles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.button, styles.primary, styles.flex, (!editing.name.trim() || busy != null) && styles.disabled]}
                disabled={!editing.name.trim() || busy != null}
                onPress={saveEdit}>
                <Text style={styles.primaryText}>Save</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>{group.name}</Text>
              {owner && (
                <Pressable
                  onPress={() => setEditing({ name: group.name, description: group.description ?? '' })}
                  hitSlop={8}
                  accessibilityRole="button">
                  <Text style={styles.link}>Edit</Text>
                </Pressable>
              )}
            </View>
            {group.description ? <Text style={styles.text}>{group.description}</Text> : null}
            <Text style={styles.muted}>
              {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
              {member ? ` · ${group.trail_count} ${group.trail_count === 1 ? 'trail' : 'trails'}` : ''}
              {isOwner(group)
                ? ' · You’re an owner'
                : isAdmin
                  ? ' · You manage it as site admin'
                  : member
                    ? ' · You’re a member'
                    : ''}
            </Text>
          </>
        )}

        {!member &&
          (group.viewer_status === 'pending' ? (
            <>
              <Text style={styles.text}>Request sent. An owner of the group needs to approve it.</Text>
              <Pressable
                style={[styles.button, styles.secondary]}
                disabled={busy != null}
                onPress={() => run('cancel', () => removeMember(group.id, userId))}>
                <Text style={styles.secondaryText}>Cancel request</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={[styles.button, styles.primary, busy != null && styles.disabled]}
              disabled={busy != null}
              onPress={() => run('join', () => requestToJoin(group.id))}>
              {busy === 'join' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Ask to join</Text>}
            </Pressable>
          ))}

        {member && (
          <Pressable
            style={[styles.button, styles.primary]}
            onPress={() => shareLink(`Join ${group.name} on TrailLedger`, groupLink(group.id))}
            accessibilityRole="button">
            <Text style={styles.primaryText}>Invite neighbors</Text>
          </Pressable>
        )}
        {member && (
          <Text style={styles.muted}>
            Send the link to anyone you’d like to add. They sign in and ask to join{owner ? '; you approve them here.' : ', and an owner approves them.'}
          </Text>
        )}
      </View>

      {message && <Text style={styles.error}>{message}</Text>}

      {owner && requests.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Requests to join</Text>
          {requests.map((m) => (
            <View key={m.user_id} style={styles.person}>
              <Avatar name={m.profile?.display_name ?? null} url={m.profile?.avatar_url ?? null} />
              <View style={styles.flex}>
                <Text style={styles.name}>{m.profile?.display_name ?? 'A neighbor'}</Text>
                <Text style={styles.muted}>Asked {timeAgo(m.requested_at, now)}</Text>
              </View>
              <Pressable
                style={[styles.small, styles.smallPrimary]}
                disabled={busy != null}
                onPress={() => run(m.user_id, () => approveMember(group.id, m.user_id))}
                accessibilityRole="button">
                <Text style={[styles.smallText, styles.smallPrimaryText]}>Approve</Text>
              </Pressable>
              <Pressable
                style={styles.small}
                disabled={busy != null}
                onPress={() => run(m.user_id, () => removeMember(group.id, m.user_id))}
                accessibilityRole="button">
                <Text style={styles.smallText}>Decline</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {member && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Trails</Text>
          {trailsQuery.data?.length === 0 && (
            <Text style={styles.muted}>No trails yet. Record one and tick this group when you save it.</Text>
          )}
          {trailsQuery.data?.map((t) => (
            <Pressable
              key={t.id}
              style={({ pressed }) => [styles.trail, pressed && styles.pressed]}
              onPress={() => router.push({ pathname: '/t/[id]', params: { id: t.id } })}
              accessibilityRole="link">
              <View style={styles.flex}>
                <Text style={styles.trailName}>{t.name}</Text>
                <Text style={styles.muted}>
                  {formatDistance(t.distance_m)} · {formatElevation(t.elevation_gain_m)} climb · by{' '}
                  {t.created_by_name ?? 'a neighbor'}
                  {(t.open_issue_count ?? 0) > 0 ? ` · ${t.open_issue_count} open issues` : ''}
                  {t.status !== 'open' ? ` · ${TRAIL_STATUS_LABEL[t.status]}` : ''}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ))}
        </View>
      )}

      {(member || isAdmin) && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Members</Text>
          {approved.map((m) => {
            const self = m.user_id === userId;
            return (
              <View key={m.user_id} style={styles.person}>
                <Avatar name={m.profile?.display_name ?? null} url={m.profile?.avatar_url ?? null} />
                <View style={styles.flex}>
                  <Text style={styles.name}>
                    {m.profile?.display_name ?? 'A neighbor'}
                    {self ? ' (you)' : ''}
                  </Text>
                  {m.role === 'owner' && <Text style={styles.role}>OWNER</Text>}
                </View>
                {owner && !self && (
                  <>
                    <Pressable
                      style={styles.small}
                      disabled={busy != null}
                      onPress={() =>
                        run(m.user_id, () => setMemberRole(group.id, m.user_id, m.role === 'owner' ? 'member' : 'owner'))
                      }
                      accessibilityRole="button">
                      <Text style={styles.smallText}>{m.role === 'owner' ? 'Make member' : 'Make owner'}</Text>
                    </Pressable>
                    <Pressable style={styles.small} disabled={busy != null} onPress={() => remove(m)} accessibilityRole="button">
                      <Text style={[styles.smallText, styles.danger]}>Remove</Text>
                    </Pressable>
                  </>
                )}
              </View>
            );
          })}
        </View>
      )}

      {member && (
        <Pressable style={styles.quiet} onPress={leave} disabled={busy != null} accessibilityRole="button">
          <Text style={styles.dangerText}>Leave group</Text>
        </Pressable>
      )}
      {owner && (
        <Pressable style={styles.quiet} onPress={destroy} disabled={busy != null} accessibilityRole="button">
          <Text style={styles.dangerText}>Delete group</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  content: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 10, borderWidth: 1, borderColor: COLORS.border },
  title: { fontSize: 20, fontWeight: '700', color: COLORS.ink, flexShrink: 1 },
  sectionTitle: { fontWeight: '700', color: COLORS.ink, fontSize: 16 },
  text: { color: COLORS.ink, lineHeight: 20, textAlign: 'left' },
  muted: { color: COLORS.muted, fontSize: 13 },
  error: { color: COLORS.record },
  link: { color: COLORS.forest, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff',
  },
  multiline: { minHeight: 70, textAlignVertical: 'top' },
  button: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  name: { color: COLORS.ink, fontWeight: '600' },
  role: { color: COLORS.moss, fontSize: 11, fontWeight: '800' },
  small: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  smallText: { color: COLORS.forest, fontWeight: '700', fontSize: 12 },
  smallPrimary: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  smallPrimaryText: { color: '#fff' },
  danger: { color: COLORS.record },
  trail: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  trailName: { color: COLORS.forest, fontWeight: '700', fontSize: 15 },
  chevron: { color: COLORS.muted, fontSize: 22 },
  pressed: { opacity: 0.6 },
  quiet: { alignItems: 'center', paddingVertical: 10 },
  dangerText: { color: COLORS.record, fontWeight: '600' },
});
