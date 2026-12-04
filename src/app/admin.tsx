import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { COLORS } from '@/constants/colors';
import {
  ADMIN_PHOTO_PAGE,
  deletePhotoAsAdmin,
  deleteTrailAsAdmin,
  deleteUser,
  fetchAdminPhotos,
  fetchAdminTrails,
  fetchAdminUsers,
  ROLE_HINT,
  ROLE_LABEL,
  setTrailPublicAsAdmin,
  setUserRole,
  type AdminPhoto,
  type AdminTrail,
  type AdminUser,
  type SiteRole,
} from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { signPhotoUrls, TRAIL_STATUS_LABEL } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/error-message';
import { formatDistance } from '@/lib/geo';
import { deleteGroup, fetchGroups, type Group } from '@/lib/groups';
import { timeAgo } from '@/lib/time';
import { useLoader } from '@/lib/use-loader';

type Tab = 'people' | 'groups' | 'trails' | 'photos';
const TABS: { key: Tab; label: string }[] = [
  { key: 'people', label: 'People' },
  { key: 'groups', label: 'Groups' },
  { key: 'trails', label: 'Trails' },
  { key: 'photos', label: 'Photos' },
];

/** Site admin: people and their roles, every group, trail and photo. */
export default function AdminScreen() {
  const { ready, isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>('people');
  const [search, setSearch] = useState('');

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!isAdmin) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Only site admins can open this page.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTab(t.key)}
            style={[styles.tab, tab === t.key && styles.tabOn]}
            accessibilityRole="tab"
            aria-selected={tab === t.key}>
            <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      {tab !== 'photos' && (
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={tab === 'people' ? 'Search names and emails' : tab === 'groups' ? 'Search groups' : 'Search trails and people'}
          placeholderTextColor="#9b968b"
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Search"
        />
      )}
      {tab === 'people' && <People search={search} />}
      {tab === 'groups' && <Groups search={search} />}
      {tab === 'trails' && <Trails search={search} />}
      {tab === 'photos' && <Photos />}
    </ScrollView>
  );
}

const matches = (search: string, ...fields: (string | null | undefined)[]) => {
  const q = search.trim().toLowerCase();
  return !q || fields.some((f) => f?.toLowerCase().includes(q));
};

/** Runs one action at a time, remembering which row it was for and any error. */
function useAction(reload: () => Promise<unknown>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}

function Loading({ error }: { error: string | null }) {
  return error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator style={styles.loading} />;
}

// ---------------------------------------------------------------------------

function People({ search }: { search: string }) {
  const { userId } = useAuth();
  const query = useLoader(fetchAdminUsers);
  const { busy, error, run } = useAction(query.reload);
  const [open, setOpen] = useState<string | null>(null);

  if (!query.data) return <Loading error={query.error} />;
  const people = query.data.filter((u) => matches(search, u.display_name, u.email));
  const now = query.loadedAt;

  const remove = async (u: AdminUser, keepSharedTrails: boolean) => {
    const ok = await confirm(
      `Delete ${u.display_name}’s account?`,
      (keepSharedTrails
        ? 'Their trails shared with groups stay (without their name). '
        : 'All their trails and trail work are deleted. ') +
        'Their photos, reports, group memberships and sign-in are deleted. This can’t be undone.',
      'Delete account',
    );
    if (ok) await run(u.id, () => deleteUser(u.id, keepSharedTrails));
  };

  return (
    <View style={styles.list}>
      <Text style={styles.muted}>
        {query.data.length} {query.data.length === 1 ? 'person' : 'people'}. Tap someone to change their role.
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {people.map((u) => {
        const self = u.id === userId;
        const expanded = open === u.id;
        return (
          <View key={u.id} style={styles.card}>
            <Pressable
              onPress={() => setOpen(expanded ? null : u.id)}
              style={styles.row}
              accessibilityRole="button"
              aria-expanded={expanded}>
              <Avatar name={u.display_name} url={u.avatar_url} size={40} />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {u.display_name}
                  {self ? ' (you)' : ''}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {u.email ?? 'No email'}
                </Text>
                <Text style={styles.small}>
                  Joined {timeAgo(u.created_at, now)}
                  {u.last_sign_in_at ? ` · signed in ${timeAgo(u.last_sign_in_at, now)}` : ''} · {u.trail_count} trails ·{' '}
                  {u.photo_count} photos · {u.group_count} groups
                </Text>
              </View>
              {u.role !== 'member' && (
                <View style={[styles.badge, u.role === 'admin' && styles.badgeAdmin]}>
                  <Text style={[styles.badgeText, u.role === 'admin' && styles.badgeTextAdmin]}>
                    {ROLE_LABEL[u.role]}
                  </Text>
                </View>
              )}
            </Pressable>
            {expanded && (
              <View style={styles.expanded}>
                <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel="Role">
                  {(Object.keys(ROLE_LABEL) as SiteRole[]).map((role) => (
                    <Pressable
                      key={role}
                      onPress={() => role !== u.role && run(u.id, () => setUserRole(u.id, role))}
                      disabled={busy != null}
                      style={[styles.segmentItem, u.role === role && styles.segmentOn]}
                      accessibilityRole="radio"
                      aria-checked={u.role === role}>
                      <Text style={[styles.segmentText, u.role === role && styles.segmentTextOn]}>
                        {ROLE_LABEL[role]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.small}>{ROLE_HINT[u.role]}</Text>
                {busy === u.id && <ActivityIndicator />}
                {!self && (
                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => remove(u, true)}
                      disabled={busy != null}
                      style={styles.smallButton}
                      accessibilityRole="button">
                      <Text style={styles.deleteText}>Delete account, keep shared trails</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => remove(u, false)}
                      disabled={busy != null}
                      style={styles.smallButton}
                      accessibilityRole="button">
                      <Text style={styles.deleteText}>Delete account and all their trails</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------

function Groups({ search }: { search: string }) {
  const router = useRouter();
  const query = useLoader(fetchGroups);
  const { busy, error, run } = useAction(query.reload);

  if (!query.data) return <Loading error={query.error} />;
  const groups = query.data.filter((g) => matches(search, g.name, g.description));

  const remove = async (g: Group) => {
    const ok = await confirm(
      `Delete ${g.name}?`,
      'The group and its member list are deleted. Trails stay with the people who shared them.',
      'Delete',
    );
    if (ok) await run(g.id, () => deleteGroup(g.id));
  };

  return (
    <View style={styles.list}>
      <Text style={styles.muted}>
        {query.data.length} {query.data.length === 1 ? 'group' : 'groups'}. Open one to approve requests, change
        owners, remove members or rename it.
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {groups.map((g) => (
        <View key={g.id} style={styles.card}>
          <Pressable
            onPress={() => router.push({ pathname: '/groups/[id]', params: { id: g.id } })}
            style={styles.row}
            accessibilityRole="link">
            <View style={styles.flex}>
              <Text style={styles.name}>{g.name}</Text>
              {g.description ? (
                <Text style={styles.muted} numberOfLines={2}>
                  {g.description}
                </Text>
              ) : null}
              <Text style={styles.small}>
                {g.member_count} {g.member_count === 1 ? 'member' : 'members'}
                {g.pending_count > 0 ? ` · ${g.pending_count} waiting to join` : ''}
                {g.viewer_role === 'owner' ? ' · you’re an owner' : g.viewer_status === 'approved' ? ' · you’re a member' : ''}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          <View style={styles.actions}>
            <Pressable onPress={() => remove(g)} disabled={busy != null} style={styles.smallButton} accessibilityRole="button">
              {busy === g.id ? <ActivityIndicator /> : <Text style={styles.deleteText}>Delete group</Text>}
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------

type TrailsData = { trails: AdminTrail[]; urls: Map<string, string> };

function Trails({ search }: { search: string }) {
  const router = useRouter();
  const load = useCallback(async (): Promise<TrailsData> => {
    const trails = await fetchAdminTrails();
    const urls = await signPhotoUrls(trails.flatMap((t) => (t.cover_path ? [t.cover_path] : []))).catch(
      () => new Map<string, string>(),
    );
    return { trails, urls };
  }, []);
  const query = useLoader(load);
  const { busy, error, run } = useAction(query.reload);

  if (!query.data) return <Loading error={query.error} />;
  const { trails, urls } = query.data;
  const shown = trails.filter((t) => matches(search, t.name, t.created_by_name, ...t.group_names));
  const now = query.loadedAt;

  const remove = async (t: AdminTrail) => {
    const ok = await confirm(
      `Delete “${t.name}”?`,
      'The trail is deleted for everyone, with its reports, photos and trail work. Copies saved on people’s ' +
        'phones stay there. This can’t be undone.',
      'Delete',
    );
    if (ok) await run(t.id, () => deleteTrailAsAdmin(t.id));
  };

  return (
    <View style={styles.list}>
      <Text style={styles.muted}>
        {trails.length} shared {trails.length === 1 ? 'trail' : 'trails'} ({trails.filter((t) => t.is_public).length}{' '}
        public).
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {shown.map((t) => {
        const cover = t.cover_path ? urls.get(t.cover_path) : undefined;
        return (
          <View key={t.id} style={styles.card}>
            <View style={styles.row}>
              <Image
                source={cover ? { uri: cover, cacheKey: t.cover_path! } : undefined}
                style={styles.trailThumb}
                contentFit="cover"
              />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {t.name}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {t.created_by_name ?? 'A former member'} · {timeAgo(t.created_at, now)}
                </Text>
                <Text style={styles.small} numberOfLines={2}>
                  {t.distance_m != null ? `${formatDistance(t.distance_m)} · ` : ''}
                  {TRAIL_STATUS_LABEL[t.status]} · {t.photo_count} photos ·{' '}
                  {t.group_names.length ? t.group_names.join(', ') : 'no groups'}
                </Text>
              </View>
            </View>
            <View style={styles.rowBetween}>
              <View style={styles.row}>
                <Switch
                  value={t.is_public}
                  onValueChange={(v) => run(t.id, () => setTrailPublicAsAdmin(t.id, v))}
                  disabled={busy != null}
                  trackColor={{ true: COLORS.forest }}
                  accessibilityLabel={`${t.name} is public`}
                />
                <Text style={styles.detail}>Public</Text>
              </View>
              <View style={styles.row}>
                {busy === t.id && <ActivityIndicator />}
                {t.viewer_can_open && (
                  <Pressable
                    onPress={() => router.push({ pathname: '/t/[id]', params: { id: t.id } })}
                    style={styles.smallButton}
                    accessibilityRole="link">
                    <Text style={styles.link}>Open</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => remove(t)}
                  disabled={busy != null}
                  style={styles.smallButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${t.name}`}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------

type PhotoPage = { photos: (AdminPhoto & { url?: string })[]; more: boolean };

async function loadPhotoPage(before?: string): Promise<PhotoPage> {
  const photos = await fetchAdminPhotos(before);
  const urls = await signPhotoUrls(photos.map((p) => p.storage_path)).catch(() => new Map<string, string>());
  return { photos: photos.map((p) => ({ ...p, url: urls.get(p.storage_path) })), more: photos.length === ADMIN_PHOTO_PAGE };
}

const noReload = async () => undefined;

function Photos() {
  const load = useCallback(() => loadPhotoPage(), []);
  const query = useLoader(load);
  // No reload after an action: that would drop the older pages already shown.
  const { busy, error, run } = useAction(noReload);
  const [loadingMore, setLoadingMore] = useState(false);

  if (!query.data) return <Loading error={query.error} />;
  const { photos, more } = query.data;
  const now = query.loadedAt;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await loadPhotoPage(photos.at(-1)?.created_at);
      query.setData({ photos: [...photos, ...next.photos], more: next.more });
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async (p: AdminPhoto) => {
    const ok = await confirm(
      'Delete this photo?',
      p.is_cover ? 'It’s the cover of its trail; the trail will have no cover until someone picks another.' : 'It’s deleted for everyone.',
      'Delete',
    );
    if (ok)
      await run(p.id, async () => {
        await deletePhotoAsAdmin(p.id);
        query.setData({ photos: photos.filter((x) => x.id !== p.id), more });
      });
  };

  return (
    <View style={styles.list}>
      <Text style={styles.muted}>Newest first, from every trail.</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {!photos.length && <Text style={styles.muted}>No photos yet.</Text>}
      <View style={styles.grid}>
        {photos.map((p) => (
          <View key={p.id} style={styles.photoCard}>
            <Image
              source={p.url ? { uri: p.url, cacheKey: p.storage_path } : undefined}
              style={styles.photo}
              contentFit="cover"
              accessibilityLabel={p.caption ?? `Photo on ${p.trail_name ?? 'a deleted trail'}`}
            />
            {p.is_cover && (
              <View style={styles.coverBadge}>
                <Text style={styles.coverText}>★ Cover</Text>
              </View>
            )}
            <View style={styles.photoInfo}>
              <Text style={styles.small} numberOfLines={1}>
                {p.trail_name ?? 'No trail'}
              </Text>
              <Text style={styles.small} numberOfLines={1}>
                {p.created_by_name ?? 'A former member'} · {p.attached_to} · {timeAgo(p.created_at, now)}
              </Text>
              {p.caption ? (
                <Text style={styles.small} numberOfLines={2}>
                  “{p.caption}”
                </Text>
              ) : null}
              <Pressable
                onPress={() => remove(p)}
                disabled={busy != null}
                accessibilityRole="button"
                accessibilityLabel="Delete photo"
                hitSlop={6}>
                {busy === p.id ? <ActivityIndicator /> : <Text style={styles.deleteText}>Delete</Text>}
              </Pressable>
            </View>
          </View>
        ))}
      </View>
      {more && (
        <Pressable onPress={loadMore} disabled={loadingMore} style={styles.moreButton} accessibilityRole="button">
          {loadingMore ? <ActivityIndicator /> : <Text style={styles.link}>Show older photos</Text>}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 12, maxWidth: 900, width: '100%', alignSelf: 'center' },
  loading: { marginTop: 24 },
  flex: { flex: 1 },
  tabs: { flexDirection: 'row', backgroundColor: '#efebe2', borderRadius: 12, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  tabOn: { backgroundColor: COLORS.card, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  tabText: { color: COLORS.muted, fontWeight: '600' },
  tabTextOn: { color: COLORS.forest },
  search: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff',
  },
  list: { gap: 10 },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: COLORS.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  detail: { color: COLORS.ink },
  muted: { color: COLORS.muted, fontSize: 13 },
  small: { color: COLORS.muted, fontSize: 12 },
  error: { color: COLORS.record },
  link: { color: COLORS.forest, fontWeight: '700' },
  chevron: { color: COLORS.muted, fontSize: 22 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: '#e3efe0' },
  badgeAdmin: { backgroundColor: COLORS.forest },
  badgeText: { fontSize: 11, fontWeight: '700', color: COLORS.forest },
  badgeTextAdmin: { color: '#fff' },
  expanded: { gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  segment: { flexDirection: 'row', borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, overflow: 'hidden' },
  segmentItem: { flex: 1, paddingVertical: 9, alignItems: 'center', backgroundColor: '#fff' },
  segmentOn: { backgroundColor: COLORS.forest },
  segmentText: { color: COLORS.ink, fontWeight: '600' },
  segmentTextOn: { color: '#fff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  deleteText: { color: COLORS.record, fontWeight: '600' },
  trailThumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: '#eee' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoCard: {
    width: 160,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  photo: { width: 160, height: 120, backgroundColor: '#eee' },
  photoInfo: { padding: 8, gap: 2 },
  coverBadge: {
    position: 'absolute',
    left: 6,
    top: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coverText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  moreButton: { alignItems: 'center', paddingVertical: 12 },
});
