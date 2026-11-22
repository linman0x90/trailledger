import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { createGroup, fetchGroups, isMember, isOwner, removeMember, requestToJoin, type Group } from '@/lib/groups';
import { useLoader } from '@/lib/use-loader';
import { errorMessage } from '@/lib/error-message';

/** Your groups, requests you've sent, other groups to join, and starting a new one. */
export default function GroupsScreen() {
  const router = useRouter();
  const { ready, userId } = useAuth();
  const load = useCallback((): Promise<Group[]> => (userId ? fetchGroups() : Promise.resolve([])), [userId]);
  const { data: groups, error, reload } = useLoader(load);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!userId) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Sign in to start a group or ask to join one.</Text>
        <Pressable style={styles.primary} onPress={() => router.push('/account')} accessibilityRole="button">
          <Text style={styles.primaryText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setMessage(null);
    try {
      await action();
      await reload();
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const create = () =>
    run('create', async () => {
      const id = await createGroup(name, description);
      setName('');
      setDescription('');
      router.push({ pathname: '/groups/[id]', params: { id } });
    });

  const mine = groups?.filter(isMember) ?? [];
  const requested = groups?.filter((g) => g.viewer_status === 'pending') ?? [];
  const others = groups?.filter((g) => g.viewer_status == null) ?? [];
  const open = (g: Group) => router.push({ pathname: '/groups/[id]', params: { id: g.id } });

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        Trails are shared with groups. Only approved members of a trail’s groups can see it, its notes and photos.
      </Text>
      {message && <Text style={styles.error}>{message}</Text>}
      {!groups && (error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator />)}

      {groups && (
        <>
          <Text style={styles.heading}>Your groups</Text>
          {mine.length === 0 && <Text style={styles.muted}>None yet. Start one below or ask to join one.</Text>}
          {mine.map((g) => (
            <GroupRow key={g.id} group={g} onPress={() => open(g)}>
              {isOwner(g) && g.pending_count > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {g.pending_count} {g.pending_count === 1 ? 'request' : 'requests'}
                  </Text>
                </View>
              )}
            </GroupRow>
          ))}

          {requested.length > 0 && <Text style={styles.heading}>Waiting for approval</Text>}
          {requested.map((g) => (
            <GroupRow key={g.id} group={g} onPress={() => open(g)}>
              <Pressable
                onPress={() => run(g.id, () => removeMember(g.id, userId))}
                disabled={busy != null}
                style={styles.smallButton}
                accessibilityRole="button">
                <Text style={styles.smallButtonText}>{busy === g.id ? '…' : 'Cancel'}</Text>
              </Pressable>
            </GroupRow>
          ))}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Start a group</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Group name, e.g. Dewatto Ridge neighbors"
              placeholderTextColor="#9b968b"
              style={styles.input}
              maxLength={80}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Who it's for (optional)"
              placeholderTextColor="#9b968b"
              style={styles.input}
              maxLength={1000}
            />
            <Pressable
              style={[styles.primary, (!name.trim() || busy != null) && styles.disabled]}
              disabled={!name.trim() || busy != null}
              onPress={create}
              accessibilityRole="button">
              {busy === 'create' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Create group</Text>}
            </Pressable>
            <Text style={styles.muted}>You’ll be its owner and approve who joins.</Text>
          </View>

          {others.length > 0 && <Text style={styles.heading}>Other groups</Text>}
          {others.map((g) => (
            <GroupRow key={g.id} group={g} onPress={() => open(g)}>
              <Pressable
                onPress={() => run(g.id, () => requestToJoin(g.id))}
                disabled={busy != null}
                style={[styles.smallButton, styles.smallPrimary]}
                accessibilityRole="button">
                <Text style={[styles.smallButtonText, styles.smallPrimaryText]}>
                  {busy === g.id ? '…' : 'Ask to join'}
                </Text>
              </Pressable>
            </GroupRow>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function GroupRow({ group, onPress, children }: { group: Group; onPress: () => void; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="link">
      <View style={styles.flex}>
        <Text style={styles.name}>
          {group.name}
          {isOwner(group) ? <Text style={styles.role}>  OWNER</Text> : null}
        </Text>
        {group.description ? (
          <Text style={styles.muted} numberOfLines={1}>
            {group.description}
          </Text>
        ) : null}
        <Text style={styles.muted}>
          {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
          {isMember(group) ? ` · ${group.trail_count} ${group.trail_count === 1 ? 'trail' : 'trails'}` : ''}
        </Text>
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  content: { padding: 16, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' },
  intro: { color: COLORS.muted, lineHeight: 20 },
  heading: { fontSize: 17, fontWeight: '700', color: COLORS.ink, marginTop: 10 },
  text: { color: COLORS.ink, textAlign: 'center' },
  muted: { color: COLORS.muted, fontSize: 13 },
  error: { color: COLORS.record },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pressed: { opacity: 0.7 },
  name: { fontWeight: '700', fontSize: 16, color: COLORS.ink },
  role: { color: COLORS.moss, fontSize: 11, fontWeight: '800' },
  badge: { backgroundColor: COLORS.record, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 10,
  },
  cardTitle: { fontWeight: '700', color: COLORS.ink, fontSize: 16 },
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
  primary: { backgroundColor: COLORS.forest, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  smallButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  smallButtonText: { color: COLORS.forest, fontWeight: '700', fontSize: 13 },
  smallPrimary: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  smallPrimaryText: { color: '#fff' },
});
