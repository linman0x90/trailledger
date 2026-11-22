import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import type { Group } from '@/lib/groups';

type Props = {
  /** The viewer's groups; undefined while loading. */
  groups: Group[] | undefined;
  selected: string[];
  onChange: (selected: string[]) => void;
  error?: string | null;
};

/** Checkbox list of the viewer's groups, for choosing who a trail is shared with. */
export function GroupPicker({ groups, selected, onChange, error }: Props) {
  const router = useRouter();

  if (!groups) {
    return error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator style={styles.loading} />;
  }
  if (!groups.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.hint}>
          You’re not in any groups yet. Trails are shared with groups, so only the neighbors you choose see them.
        </Text>
        <Pressable onPress={() => router.push('/groups')} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.link}>Find or start a group ›</Text>
        </Pressable>
      </View>
    );
  }

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);

  return (
    <View style={styles.list}>
      {groups.map((g) => {
        const on = selected.includes(g.id);
        return (
          <Pressable
            key={g.id}
            onPress={() => toggle(g.id)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}>
            <View style={[styles.box, on && styles.boxOn]}>{on && <Text style={styles.tick}>✓</Text>}</View>
            <View style={styles.flex}>
              <Text style={styles.name}>{g.name}</Text>
              <Text style={styles.hint}>
                {g.member_count} {g.member_count === 1 ? 'member' : 'members'}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { padding: 8, alignSelf: 'flex-start' },
  list: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  pressed: { opacity: 0.6 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  boxOn: { backgroundColor: COLORS.moss, borderColor: COLORS.moss },
  tick: { color: '#fff', fontWeight: '800', fontSize: 14, lineHeight: 16 },
  name: { color: COLORS.ink, fontWeight: '600' },
  hint: { color: COLORS.muted, fontSize: 12 },
  empty: { gap: 6 },
  link: { color: COLORS.forest, fontWeight: '700' },
  error: { color: COLORS.record },
});
